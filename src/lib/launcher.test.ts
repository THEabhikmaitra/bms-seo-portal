import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDesktopLauncher,
  buildWindowsOneLineCommand,
  validateLauncherOrigin,
} from "./launcher";

test("validateLauncherOrigin normalizes clean origins and rejects injection attempts", () => {
  assert.equal(
    validateLauncherOrigin("http://192.168.1.2:3000/login?foo=1"),
    "http://192.168.1.2:3000"
  );
  assert.equal(
    validateLauncherOrigin("HTTPS://SEO.EXAMPLE.COM"),
    "https://seo.example.com"
  );
  assert.throws(() => validateLauncherOrigin("javascript:alert(1)"));
  assert.throws(() => validateLauncherOrigin("http://evil.com&calc.exe"));
  assert.throws(() => validateLauncherOrigin("http://user:pass@192.168.1.2:3000"));
});

test("buildDesktopLauncher generates OS-specific standalone --app shortcuts", () => {
  const win = buildDesktopLauncher("http://192.168.1.2:3000", "windows");
  assert.equal(win.filename, "BMS-Desktop-App.cmd");
  assert.match(win.body, /BMS-Setup\.cmd/);
  assert.match(win.body, /--app=/);
  assert.match(win.body, /BMS SEO Portal\.lnk/);

  const mac = buildDesktopLauncher("http://192.168.1.2:3000", "mac");
  assert.equal(mac.filename, "BMS-Desktop-App.command");
  assert.match(mac.body, /install-mac-host\.sh/);
  assert.match(mac.body, /BMS SEO Portal\.app/);
  assert.match(mac.body, /--app=/);

  const linux = buildDesktopLauncher("http://192.168.1.2:3000", "linux");
  assert.equal(linux.filename, "bms-seo-portal.desktop");
  assert.match(linux.body, /Name=BMS SEO Portal/);

  const clientOnly = buildDesktopLauncher(
    "http://192.168.1.2:3000",
    "windows",
    "client"
  );
  assert.equal(clientOnly.filename, "BMS-Desktop-App.cmd");
  assert.doesNotMatch(clientOnly.body, /BMS-Setup\.cmd/);

  const autoCmd = buildWindowsOneLineCommand(
    "http://192.168.1.2:3000/login",
    "auto"
  );
  assert.match(autoCmd, /BMS-Setup\.cmd/);
  assert.match(autoCmd, /http:\/\/192\.168\.1\.2:3000/);
  assert.match(autoCmd, /BMS\.lnk/);
  assert.ok(autoCmd.length <= 259);

  const hostCmd = buildWindowsOneLineCommand("http://192.168.1.2:3000", "host");
  assert.match(hostCmd, /BMS-Setup\.cmd/);
  assert.ok(hostCmd.length <= 259);
});
