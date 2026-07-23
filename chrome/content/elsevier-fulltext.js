/* global IOUtils, PathUtils, Services */

(() => {
  const PLUGIN_ID = "zotero-elsevier-fulltext@ching-chiang.github.io";
  const PREF_PREFIX = "extensions.zotero-elsevier-fulltext";
  const MENU_ID = "elsevier-fulltext-download-menuitem";
  const CLEANUP_MENU_ID = "elsevier-fulltext-cleanup-menuitem";
  const API_ROOT = "https://api.elsevier.com/content";
  const DEFAULT_MAX_BATCH_SIZE = 20;
  const MAX_ALLOWED_BATCH_SIZE = 100;

  const plugin = {
    windows: new Map(),
    running: false,
    preferencePaneID: null,

    async startup({ id, rootURI }) {
      this.id = id;
      this.rootURI = rootURI;
      await Promise.all([
        Zotero.initializationPromise,
        Zotero.uiReadyPromise
      ]);

      this.preferencePaneID = Zotero.PreferencePanes.register({
        pluginID: PLUGIN_ID,
        src: "chrome://elsevier-fulltext/content/preferences.xhtml",
        label: "Elsevier API 全文"
      });

      for (const win of Zotero.getMainWindows()) {
        await this.addToWindow(win);
      }
    },

    async shutdown() {
      for (const win of [...this.windows.keys()]) {
        this.removeFromWindow(win);
      }
      this.windows.clear();
    },

    async addToWindow(win) {
      if (!win || this.windows.has(win)) {
        return;
      }

      const doc = win.document;
      const itemMenu = doc.getElementById("zotero-itemmenu");
      if (!itemMenu) {
        return;
      }

      const separator = doc.createXULElement("menuseparator");
      separator.id = MENU_ID + "-separator";

      const menuItem = doc.createXULElement("menuitem");
      menuItem.id = MENU_ID;
      menuItem.setAttribute("label", "通过 Elsevier API 获取全文");
      menuItem.setAttribute("accesskey", "E");

      const cleanupMenuItem = doc.createXULElement("menuitem");
      cleanupMenuItem.id = CLEANUP_MENU_ID;
      cleanupMenuItem.setAttribute("label", "删除 Elsevier 一页错误 PDF");

      const updateVisibility = () => {
        const selected = win.ZoteroPane?.getSelectedItems?.() || [];
        const visible = selected.some(item =>
          item?.isRegularItem?.() && Boolean(this.extractDOI(item))
        );
        const cleanupVisible = selected.some(item =>
          item?.isRegularItem?.() || item?.isAttachment?.()
        );
        separator.hidden = !visible && !cleanupVisible;
        menuItem.hidden = !visible;
        menuItem.disabled = this.running;
        cleanupMenuItem.hidden = !cleanupVisible;
        cleanupMenuItem.disabled = this.running;
      };

      const onCommand = () => {
        this.downloadSelected(win).catch(error => {
          Zotero.logError(error);
          this.alert(win, "Elsevier API 获取全文", this.describeError(error));
        });
      };

      const onCleanupCommand = () => {
        this.cleanupSelectedPreviews(win).catch(error => {
          Zotero.logError(error);
          this.alert(win, "清理 Elsevier 一页错误 PDF", this.describeError(error));
        });
      };

      itemMenu.addEventListener("popupshowing", updateVisibility);
      menuItem.addEventListener("command", onCommand);
      cleanupMenuItem.addEventListener("command", onCleanupCommand);
      itemMenu.appendChild(separator);
      itemMenu.appendChild(menuItem);
      itemMenu.appendChild(cleanupMenuItem);
      this.windows.set(win, {
        itemMenu,
        separator,
        menuItem,
        cleanupMenuItem,
        updateVisibility,
        onCommand,
        onCleanupCommand
      });
    },

    removeFromWindow(win) {
      const state = this.windows.get(win);
      if (!state) {
        return;
      }
      state.itemMenu.removeEventListener("popupshowing", state.updateVisibility);
      state.menuItem.removeEventListener("command", state.onCommand);
      state.cleanupMenuItem.removeEventListener("command", state.onCleanupCommand);
      state.separator.remove();
      state.menuItem.remove();
      state.cleanupMenuItem.remove();
      this.windows.delete(win);
    },

    getPref(name) {
      return Zotero.Prefs.get(`${PREF_PREFIX}.${name}`, true);
    },

    setPref(name, value) {
      return Zotero.Prefs.set(`${PREF_PREFIX}.${name}`, value, true);
    },

    getMaxBatchSize() {
      const configured = Number.parseInt(this.getPref("maxBatchSize"), 10);
      if (!Number.isFinite(configured)) {
        return DEFAULT_MAX_BATCH_SIZE;
      }
      return Math.min(MAX_ALLOWED_BATCH_SIZE, Math.max(1, configured));
    },

    normalizeDOI(value) {
      if (!value) {
        return "";
      }
      return String(value)
        .trim()
        .replace(/^doi\s*:\s*/i, "")
        .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
        .replace(/[\s\]\[{}<>"']+$/g, "")
        .replace(/[.,;:]+$/g, "")
        .trim();
    },

    extractDOI(item) {
      let doi = "";
      try {
        doi = item.getField("DOI");
      }
      catch (error) {}
      if (doi) {
        return this.normalizeDOI(doi);
      }

      let extra = "";
      try {
        extra = item.getField("extra") || "";
      }
      catch (error) {}
      const match = extra.match(/^DOI\s*:\s*(10\.\d{4,9}\/\S+)/im);
      return match ? this.normalizeDOI(match[1]) : "";
    },

    async getCredentials() {
      const apiKey = String(this.getPref("apiKey") || "").trim();
      return apiKey ? {
        apiKey,
        instToken: String(this.getPref("instToken") || "").trim(),
        source: "插件设置"
      } : null;
    },

    buildHeaders(credentials, accept = "application/pdf") {
      const headers = {
        Accept: accept,
        "X-ELS-APIKey": credentials.apiKey
      };
      if (credentials.instToken) {
        headers["X-ELS-Insttoken"] = credentials.instToken;
      }
      return headers;
    },

    isPDFHeader(bytes) {
      return Boolean(bytes)
        && bytes.length >= 5
        && bytes[0] === 0x25
        && bytes[1] === 0x50
        && bytes[2] === 0x44
        && bytes[3] === 0x46
        && bytes[4] === 0x2d;
    },

    isLimitedPreviewStatus(status) {
      const value = String(status || "");
      return /limited\s+to\s+(?:the\s+)?first\s+page/i.test(value)
        || /requestor\s+not\s+entitled\s+to\s+resource/i.test(value);
    },

    isLegacyPreviewTitle(title) {
      return String(title || "") === "Elsevier Full Text PDF";
    },

    async getPDFPageCount(attachment) {
      try {
        const stats = await Zotero.Fulltext.getPages(attachment.id);
        const indexedTotal = Number(stats?.total);
        if (Number.isFinite(indexedTotal) && indexedTotal > 0) {
          return indexedTotal;
        }

        const result = await Zotero.PDFWorker.getFullText(attachment.id, 1, true);
        const workerTotal = Number(result?.totalPages);
        return Number.isFinite(workerTotal) && workerTotal > 0 ? workerTotal : null;
      }
      catch (error) {
        Zotero.debug(`Elsevier Full Text: cannot determine PDF page count for item ${attachment.id}: ${error.message}`);
        return null;
      }
    },

    async isLegacySinglePagePreview(attachment) {
      if (!this.isLegacyPreviewTitle(attachment.getField("title"))) {
        return false;
      }
      return await this.getPDFPageCount(attachment) === 1;
    },

    async hasPDFAttachment(item) {
      for (const attachmentID of item.getAttachments()) {
        const attachment = Zotero.Items.get(attachmentID);
        if (!attachment) {
          continue;
        }
        if (attachment.attachmentContentType === "application/pdf") {
          if (await this.isLegacySinglePagePreview(attachment)) {
            continue;
          }
          return true;
        }
        const path = await attachment.getFilePathAsync?.();
        if (path && path.toLowerCase().endsWith(".pdf")) {
          if (await this.isLegacySinglePagePreview(attachment)) {
            continue;
          }
          return true;
        }
      }
      return false;
    },

    async collectLegacySinglePagePreviews(selectedItems) {
      const candidates = new Map();
      for (const item of selectedItems) {
        if (item?.isAttachment?.()) {
          candidates.set(item.id, item);
          continue;
        }
        if (!item?.isRegularItem?.()) {
          continue;
        }
        for (const attachmentID of item.getAttachments()) {
          const attachment = Zotero.Items.get(attachmentID);
          if (attachment) {
            candidates.set(attachment.id, attachment);
          }
        }
      }

      const previews = [];
      for (const attachment of candidates.values()) {
        if (await this.isLegacySinglePagePreview(attachment)) {
          previews.push(attachment);
        }
      }
      return previews;
    },

    async cleanupSelectedPreviews(win) {
      if (this.running) {
        this.alert(win, "清理 Elsevier 一页错误 PDF", "已有插件任务正在运行，请等待当前任务结束。");
        return;
      }

      const selected = win.ZoteroPane?.getSelectedItems?.() || [];
      this.running = true;
      this.refreshMenuStates();
      let previews;
      try {
        previews = await this.collectLegacySinglePagePreviews(selected);
      }
      finally {
        this.running = false;
        this.refreshMenuStates();
      }

      if (!previews.length) {
        this.alert(
          win,
          "清理 Elsevier 一页错误 PDF",
          "所选范围内没有发现由旧版插件生成、且确认只有一页的 Elsevier PDF。"
        );
        return;
      }

      const confirmed = Services.prompt.confirm(
        win || null,
        "清理 Elsevier 一页错误 PDF",
        `发现 ${previews.length} 个由旧版插件生成的一页 PDF。是否将它们移到 Zotero 回收站？\n\n此操作不会删除其他标题的 PDF，也不会永久清空文件。`
      );
      if (!confirmed) {
        return;
      }

      this.running = true;
      this.refreshMenuStates();
      try {
        await Zotero.Items.trashTx(previews.map(attachment => attachment.id));
      }
      finally {
        this.running = false;
        this.refreshMenuStates();
      }
      this.alert(
        win,
        "清理 Elsevier 一页错误 PDF",
        `已将 ${previews.length} 个一页错误 PDF 移到 Zotero 回收站。`
      );
    },

    async downloadSelected(win) {
      if (this.running) {
        this.alert(win, "Elsevier API 获取全文", "已有下载任务正在运行。请等待当前任务结束。");
        return;
      }

      const credentials = await this.getCredentials();
      if (!credentials?.apiKey) {
        this.alert(
          win,
          "Elsevier API 获取全文",
          "未找到 Elsevier API Key。请在 Zotero 设置的“Elsevier API 全文”中填写并保存 Key。"
        );
        return;
      }

      const candidates = (win.ZoteroPane?.getSelectedItems?.() || [])
        .filter(item => item?.isRegularItem?.())
        .map(item => ({ item, doi: this.extractDOI(item) }))
        .filter(entry => entry.doi);

      if (!candidates.length) {
        this.alert(win, "Elsevier API 获取全文", "所选条目没有可用 DOI。");
        return;
      }

      const maxBatchSize = this.getMaxBatchSize();
      if (candidates.length > maxBatchSize) {
        this.alert(
          win,
          "Elsevier API 获取全文",
          `当前设置每次最多处理 ${maxBatchSize} 篇。请减少选择数量，或在插件设置中调整上限。`
        );
        return;
      }

      this.running = true;
      this.refreshMenuStates();
      const progress = new Zotero.ProgressWindow({ closeOnClick: false });
      progress.changeHeadline("Elsevier API 获取全文");
      progress.addDescription(`正在顺序处理 ${candidates.length} 篇文献，凭据来源：${credentials.source}`);
      progress.show();

      const results = [];
      try {
        for (let index = 0; index < candidates.length; index++) {
          const { item, doi } = candidates[index];
          const title = item.getField("title") || doi;
          progress.changeHeadline(`Elsevier API：${index + 1}/${candidates.length}`);

          if (this.getPref("skipExistingPDF") && await this.hasPDFAttachment(item)) {
            results.push({ title, doi, status: "skipped", message: "已有 PDF" });
            continue;
          }

          try {
            const attachment = await this.downloadAndAttach(item, doi, credentials);
            results.push({ title, doi, status: "success", attachmentID: attachment.id });
          }
          catch (error) {
            Zotero.debug(`Elsevier Full Text failed for ${doi}: ${this.describeError(error)}`);
            results.push({ title, doi, status: "failed", message: this.describeError(error) });
          }

          if (index < candidates.length - 1) {
            await Zotero.Promise.delay(1200);
          }
        }
      }
      finally {
        this.running = false;
        this.refreshMenuStates();
        progress.startCloseTimer(1000);
      }

      const success = results.filter(result => result.status === "success").length;
      const skipped = results.filter(result => result.status === "skipped").length;
      const failed = results.filter(result => result.status === "failed");
      let message = `成功附加：${success}\n跳过：${skipped}\n失败：${failed.length}`;
      if (failed.length) {
        message += "\n\n失败明细：\n" + failed
          .slice(0, 8)
          .map(result => `${result.doi}：${result.message}`)
          .join("\n");
        if (failed.length > 8) {
          message += `\n另有 ${failed.length - 8} 条失败记录。`;
        }
      }
      this.alert(win, "Elsevier API 获取全文", message);
    },

    async downloadAndAttach(item, doi, credentials) {
      const encodedDOI = encodeURIComponent(doi);
      const url = `${API_ROOT}/article/doi/${encodedDOI}?httpAccept=application%2Fpdf`;
      const tempPath = PathUtils.join(
        PathUtils.tempDir,
        `zotero-elsevier-${item.key}-${Date.now()}.pdf`
      );

      try {
        const request = await Zotero.HTTP.download(url, tempPath, {
          headers: this.buildHeaders(credentials),
          timeout: 90000,
          errorDelayMax: 0,
          anon: true
        });
        const elsevierStatus = request.getResponseHeader("X-ELS-Status") || "";
        if (this.isLimitedPreviewStatus(elsevierStatus)) {
          const error = new Error("Elsevier 仅返回第一页预览，当前请求没有全文授权");
          error.code = "LIMITED_PREVIEW";
          throw error;
        }
        const contentType = String(request.getResponseHeader("Content-Type") || "").toLowerCase();
        const signature = await IOUtils.read(tempPath, { maxBytes: 5 });
        if (!contentType.includes("application/pdf") || !this.isPDFHeader(signature)) {
          const error = new Error("Elsevier API 未返回有效 PDF");
          error.code = "NOT_PDF";
          throw error;
        }

        const fileBaseName = Zotero.Attachments.getFileBaseNameFromItem(item, {
          attachmentTitle: "Elsevier Full Text PDF"
        });
        const attachment = await Zotero.Attachments.importFromFile({
          file: tempPath,
          parentItemID: item.id,
          title: "Elsevier Full Text PDF",
          contentType: "application/pdf",
          fileBaseName
        });
        attachment.setField("url", `https://doi.org/${doi}`);
        attachment.setField("accessDate", "CURRENT_TIMESTAMP");
        await attachment.saveTx();
        return attachment;
      }
      finally {
        if (await IOUtils.exists(tempPath)) {
          await IOUtils.remove(tempPath, { ignoreAbsent: true });
        }
      }
    },

    describeError(error) {
      const status = error?.xmlhttp?.status || error?.status || 0;
      if (status === 400) return "请求格式或 DOI 无效";
      if (status === 401) return "API Key 无效或未通过认证";
      if (status === 403) return "没有该全文的机构订阅/API 权限";
      if (status === 404) return "Elsevier API 中未找到该文献";
      if (status === 429) return "API 调用频率或额度已超限";
      if (error?.code === "LIMITED_PREVIEW") return error.message;
      if (error?.code === "NOT_PDF") return error.message;
      if (/timed?\s*out|timeout/i.test(error?.message || "")) return "连接 Elsevier API 超时";
      if (/resolve|dns|getaddrinfo/i.test(error?.message || "")) return "无法解析 api.elsevier.com，请检查 DNS";
      return error?.message || "未知错误";
    },

    refreshMenuStates() {
      for (const state of this.windows.values()) {
        state.menuItem.disabled = this.running;
        state.cleanupMenuItem.disabled = this.running;
      }
    },

    alert(win, title, message) {
      Services.prompt.alert(win || null, title, message);
    },

    async onPrefsLoad(win) {
      const doc = win.document;
      const testButton = doc.getElementById("elsevier-fulltext-test-button");
      const status = doc.getElementById("elsevier-fulltext-credential-status");
      testButton?.addEventListener("command", () => this.testFromPreferences(win));

      const credentials = await this.getCredentials();
      if (status) {
        status.textContent = credentials?.apiKey
          ? `已检测到 API Key（来源：${credentials.source}）`
          : "尚未检测到 API Key";
      }
    },

    async testFromPreferences(win) {
      const doc = win.document;
      const keyInput = doc.getElementById("elsevier-fulltext-api-key");
      const tokenInput = doc.getElementById("elsevier-fulltext-inst-token");
      const status = doc.getElementById("elsevier-fulltext-test-status");
      const enteredKey = String(keyInput?.value || "").trim();
      if (enteredKey) {
        this.setPref("apiKey", enteredKey);
        this.setPref("instToken", String(tokenInput?.value || "").trim());
      }

      const credentials = await this.getCredentials();
      if (!credentials?.apiKey) {
        status.textContent = "测试失败：未找到 API Key";
        return;
      }

      status.textContent = "正在测试 Elsevier API...";
      try {
        await Zotero.HTTP.request(
          "GET",
          `${API_ROOT}/serial/title?count=1`,
          {
            headers: this.buildHeaders(credentials, "application/json"),
            timeout: 30000,
            errorDelayMax: 0,
            anon: true
          }
        );
        status.textContent = `测试成功：API Key 有效（来源：${credentials.source}）`;
      }
      catch (error) {
        status.textContent = `测试失败：${this.describeError(error)}`;
      }
    }
  };

  Zotero.ElsevierFullText = plugin;
})();
