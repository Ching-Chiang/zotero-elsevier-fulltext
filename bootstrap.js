var chromeHandle;

function install(data, reason) {}

async function startup({ id, resourceURI, rootURI }, reason) {
  await Zotero.initializationPromise;
  rootURI = rootURI || resourceURI.spec;

  var addonManagerStartup = Components.classes[
    "@mozilla.org/addons/addon-manager-startup;1"
  ].getService(Components.interfaces.amIAddonManagerStartup);
  var manifestURI = Services.io.newURI(rootURI + "manifest.json");
  chromeHandle = addonManagerStartup.registerChrome(manifestURI, [
    ["content", "elsevier-fulltext", rootURI + "chrome/content/"]
  ]);

  var context = { rootURI };
  context._globalThis = context;
  Services.scriptloader.loadSubScript(
    rootURI + "chrome/content/elsevier-fulltext.js",
    context
  );
  await Zotero.ElsevierFullText.startup({ id, rootURI });
}

async function onMainWindowLoad({ window }, reason) {
  await Zotero.ElsevierFullText?.addToWindow(window);
}

async function onMainWindowUnload({ window }, reason) {
  Zotero.ElsevierFullText?.removeFromWindow(window);
}

async function shutdown({ id, rootURI }, reason) {
  if (typeof Zotero === "undefined") {
    Zotero = Components.classes["@zotero.org/Zotero;1"]
      .getService(Components.interfaces.nsISupports)
      .wrappedJSObject;
  }

  await Zotero.ElsevierFullText?.shutdown();
  if (reason === APP_SHUTDOWN) {
    return;
  }

  Cu.unload(rootURI + "chrome/content/elsevier-fulltext.js");
  delete Zotero.ElsevierFullText;
  if (chromeHandle) {
    chromeHandle.destruct();
    chromeHandle = null;
  }
}

function uninstall(data, reason) {}
