const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const context = {
  Zotero: {},
  IOUtils: {},
  PathUtils: {},
  Services: {},
  console
};
vm.createContext(context);
const source = fs.readFileSync(
  path.join(__dirname, "..", "chrome", "content", "elsevier-fulltext.js"),
  "utf8"
);
vm.runInContext(source, context);

const plugin = context.Zotero.ElsevierFullText;

assert.equal(
  plugin.normalizeDOI("https://doi.org/10.1016/j.frl.2024.106484."),
  "10.1016/j.frl.2024.106484"
);
assert.equal(plugin.normalizeDOI("DOI: 10.1016/S0140-6736(20)31589-7"), "10.1016/S0140-6736(20)31589-7");
assert.equal(
  plugin.extractDOI({
    getField(field) {
      return field === "extra" ? "PMID: 1\nDOI: 10.1016/test.123" : "";
    }
  }),
  "10.1016/test.123"
);
assert.equal(plugin.isPDFHeader(Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d])), true);
assert.equal(plugin.isPDFHeader(Uint8Array.from([0x7b, 0x22, 0x65, 0x72, 0x72])), false);
assert.equal(
  plugin.isLimitedPreviewStatus("WARNING - Response limited to first page because requestor not entitled to resource"),
  true
);
assert.equal(plugin.isLimitedPreviewStatus("OK"), false);
assert.equal(plugin.isLegacyPreviewTitle("Elsevier Full Text PDF"), true);
assert.equal(plugin.isLegacyPreviewTitle("Publisher PDF"), false);
assert.equal(plugin.describeError({ xmlhttp: { status: 403 } }), "没有该全文的机构订阅/API 权限");
assert.equal(
  plugin.describeError({ code: "LIMITED_PREVIEW", message: "Elsevier 仅返回第一页预览，当前请求没有全文授权" }),
  "Elsevier 仅返回第一页预览，当前请求没有全文授权"
);

plugin.getPref = () => 50;
assert.equal(plugin.getMaxBatchSize(), 50);
plugin.getPref = () => 500;
assert.equal(plugin.getMaxBatchSize(), 100);
plugin.getPref = () => 0;
assert.equal(plugin.getMaxBatchSize(), 1);
plugin.getPref = () => "invalid";
assert.equal(plugin.getMaxBatchSize(), 20);

(async () => {
  const attachments = new Map([
    [11, { id: 11 }],
    [12, { id: 12 }]
  ]);
  context.Zotero.Items = {
    get(id) {
      return attachments.get(id);
    }
  };
  plugin.isLegacySinglePagePreview = async attachment => attachment.id === 11;
  const previews = await plugin.collectLegacySinglePagePreviews([
    {
      isAttachment: () => false,
      isRegularItem: () => true,
      getAttachments: () => [11, 12]
    },
    {
      id: 11,
      isAttachment: () => true
    }
  ]);
  assert.equal(previews.map(attachment => attachment.id).join(","), "11");
  console.log("core tests passed");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
