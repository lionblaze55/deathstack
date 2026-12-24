/**
 * The update check and popup, for the Android app. In a browser there is nothing to update:
 * `Updates.available` is false and none of this shows.
 *
 * The work happens in Kotlin (app/.../UpdateBridge.kt), reached through window.AndroidUpdate:
 *   check(manual)  asks GitHub for a newer release
 *   install()      downloads what was found and opens Android's installer
 * It answers by calling the on* functions on `Updates` below, by name. Don't rename them alone.
 *
 * Works closely with ui/sheets/settings.js (the Updates section), ui/screens/title.js (shows a
 * release that was found while something else was open) and ui/sheets/sheet.js.
 */

/** Shortest time between automatic checks, in milliseconds, so GitHub isn't asked every launch. */
const UPDATE_GAP = 6 * 3600 * 1000;

const Updates = {
  /** True inside the Android app. */
  available: !!window.AndroidUpdate,
  /** The release on offer: { version, notes, size }, or null. */
  found: null,
  /** The line under the notes while downloading or after a failure. */
  status: '',
  /** True from tapping Update until the installer opens or the download fails. */
  busy: false,

  /** Checks once when the game opens, unless it is switched off or checked recently. */
  auto() {
    if (!this.available || !CFG.updates) return;
    if (Date.now() - (+store.get('updateCheck') || 0) > UPDATE_GAP)
      window.AndroidUpdate.check(false);
  },

  /** Shows the popup if a release is waiting and nothing else is open. */
  showWaiting() {
    if (this.found && !SHEET && CFG.updates) this.popup();
  },

  /** Opens the popup: what is new, and the choice to update, wait or never be asked again. */
  popup() {
    openSheet(() => {
      const r = this.found;
      if (!r) return null;
      const size = r.size ? ' · ' + (r.size / 1048576).toFixed(1) + ' MB' : '';
      return {
        title: 'Update available',
        sub: `Deathstack ${r.version}${size}. You have ${VERSION}.`,
        body: `<div class="note update-notes">${esc(r.notes || 'No notes for this version.')}</div>
          <p class="note" role="status">${esc(this.status)}</p>
          <div class="btnrow"><button class="btn go" data-a="updateGo" ${this.busy ? 'disabled' : ''}>Update</button><button class="btn alt" data-a="updateLater">Later</button></div>
          <button class="btn alt" data-a="updateNever" ${this.busy ? 'disabled' : ''}>Don't show again</button>`,
      };
    });
  },

  // ---- Answers from Kotlin ----

  /** A check finished. `release` is null when this is the latest version. */
  onChecked(release, manual) {
    store.set('updateCheck', String(Date.now()));
    this.found = release;
    this.status = '';
    this.busy = false;
    if (!release) {
      if (manual) toast('You have the latest version.');
    } else if (manual) this.popup();
    // Don't interrupt a run: the title screen shows it.
    else if (!G) this.showWaiting();
  },
  /** GitHub couldn't be reached. Automatic checks stay quiet: being offline is normal. */
  onCheckFailed(manual) {
    if (manual) toast("Couldn't reach GitHub. Check your connection.");
  },
  /** Download progress in whole percents. */
  onProgress(percent) {
    this.status = 'Downloading: ' + percent + '%';
    drawSheet();
  },
  /** Android's installer is now on screen; the popup has done its job. */
  onInstalling() {
    this.busy = false;
    this.status = '';
    closeSheet();
  },
  onInstallFailed() {
    this.busy = false;
    this.status = "The download didn't work. Try again later.";
    drawSheet();
  },
};

/** Update button in the popup: downloads the release and opens the installer. */
ACT.updateGo = () => {
  Updates.busy = true;
  Updates.onProgress(0);
  window.AndroidUpdate.install();
};
/** Later button: closes the popup and forgets the release until the next check. */
ACT.updateLater = () => {
  if (!Updates.busy) Updates.found = null;
  closeSheet();
};
/** "Don't show again" button: turns automatic checks off. Settings can turn them back on. */
ACT.updateNever = () => {
  CFG.updates = false;
  saveCfg();
  Updates.found = null;
  closeSheet();
  toast('You can turn update checks back on in Settings.');
};
/** "Check now" button in Settings. */
ACT.updateCheck = () => {
  toast('Checking for updates');
  window.AndroidUpdate.check(true);
};
