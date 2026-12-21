#!/usr/bin/env python3
"""Add the MediaAtlas-style APK installer to the generated Capacitor Android project."""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "android" / "app" / "src" / "main"
JAVA_DIR = APP / "java" / "com" / "alidincer" / "citygatep111"
PLUGIN_SRC = ROOT / "scripts" / "ApkInstallerPlugin.java"


def patch_manifest() -> None:
    path = APP / "AndroidManifest.xml"
    text = path.read_text()
    perm = '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />'
    if perm not in text:
        needle = '<uses-permission android:name="android.permission.INTERNET" />'
        if needle not in text:
            raise SystemExit("INTERNET permission missing from AndroidManifest.xml")
        text = text.replace(needle, needle + "\n    " + perm, 1)
    query = """    <queries>
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:mimeType="application/vnd.android.package-archive" />
        </intent>
    </queries>
"""
    if "application/vnd.android.package-archive" not in text:
        text = text.replace("</manifest>", query + "</manifest>", 1)
    path.write_text(text)


def patch_file_paths() -> None:
    path = APP / "res" / "xml" / "file_paths.xml"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            """<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <files-path name="files" path="." />
    <cache-path name="cache" path="." />
    <external-files-path name="external_files" path="." />
    <external-cache-path name="external_cache" path="." />
</paths>
"""
        )
        return
    text = path.read_text()
    additions = []
    if "files-path" not in text:
        additions.append('    <files-path name="files" path="." />')
    if "cache-path" not in text:
        additions.append('    <cache-path name="cache" path="." />')
    if "external-files-path" not in text:
        additions.append('    <external-files-path name="external_files" path="." />')
    if additions:
        text = text.replace("</paths>", "\n".join(additions) + "\n</paths>", 1)
        path.write_text(text)


def patch_main_activity() -> None:
    JAVA_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(PLUGIN_SRC, JAVA_DIR / "ApkInstallerPlugin.java")
    main = JAVA_DIR / "MainActivity.java"
    main.write_text(
        """package com.alidincer.citygatep111;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ApkInstallerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
"""
    )


def main() -> None:
    if not (APP / "AndroidManifest.xml").exists():
        raise SystemExit("Android project is missing; run cap add android first")
    patch_manifest()
    patch_file_paths()
    patch_main_activity()
    print("Android installer patch applied")


if __name__ == "__main__":
    main()
