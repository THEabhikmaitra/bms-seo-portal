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
  assert.match(win.body, /--app=/);
  assert.match(win.body, /BMS SEO Portal\.lnk/);

  const mac = buildDesktopLauncher("http://192.168.1.2:3000", "mac");
  assert.equal(mac.filename, "BMS-Desktop-App.command");
  assert.match(mac.body, /--app=/);

  const linux = buildDesktopLauncher("http://192.168.1.2:3000", "linux");
  assert.equal(linux.filename, "bms-seo-portal.desktop");
  assert.match(linux.body, /Name=BMS SEO Portal/);

  const hostWin = buildDesktopLauncher(
    "http://192.168.1.2:3000",
    "windows",
    "host"
  );
  assert.equal(hostWin.filename, "BMS-Host-Autostart-Setup.cmd");
  assert.match(hostWin.body, /Install-BMS-Host-Autostart\.cmd/);

  const clientCmd = buildWindowsOneLineCommand(
    "http://192.168.1.2:3000/login",
    "client"
  );
  assert.match(clientCmd, /http:\/\/192\.168\.1\.2:3000/);
  assert.match(clientCmd, /BMS\.lnk/);
  assert.ok(clientCmd.length <= 259);

  const hostCmd = buildWindowsOneLineCommand("http://192.168.1.2:3000", "host");
  assert.match(hostCmd, /Install-BMS-Host-Autostart\.cmd/);
  assert.ok(hostCmd.length <= 259);
});
