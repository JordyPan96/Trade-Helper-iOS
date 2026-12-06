import os
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile


def verify_signed_entitlements(archive, executable_path, bundle_id):
    with TemporaryDirectory(prefix="trade-helper-ipa-") as directory:
        binary = Path(directory) / "app-executable"
        try:
            with archive.open(executable_path) as source, binary.open("wb") as target:
                shutil.copyfileobj(source, target)
        except KeyError as error:
            raise ValueError("IPA is missing the main executable.") from error

        result = subprocess.run(
            ["/usr/bin/codesign", "--display", "--entitlements", "-", "--xml", str(binary)],
            capture_output=True,
            check=False,
        )
        if result.returncode or not result.stdout:
            raise ValueError("Could not read entitlements from the signed iOS executable.")
        entitlements = plistlib.loads(result.stdout)

    if not isinstance(entitlements, dict):
        raise ValueError("The signed entitlement plist must be a dictionary.")
    apple_signin = entitlements.get("com.apple.developer.applesignin")
    if not isinstance(apple_signin, list) or "Default" not in apple_signin:
        raise ValueError("The iOS signature is missing the Sign in with Apple entitlement.")
    application_id = entitlements.get("application-identifier")
    if not isinstance(application_id, str) or application_id.partition(".")[2] != bundle_id:
        raise ValueError("The signed application identifier does not match the iOS bundle ID.")


def verify_privacy_manifest(archive, app_path):
    manifest = plistlib.loads(archive.read(app_path + "/PrivacyInfo.xcprivacy"))
    expected = {
        "Name", "EmailAddress", "PhoneNumber", "UserID", "OtherFinancialInfo",
        "PhotosorVideos", "OtherUserContent", "CustomerSupport", "CoarseLocation", "OtherDiagnosticData",
    }
    declared = {
        entry["NSPrivacyCollectedDataType"].removeprefix("NSPrivacyCollectedDataType")
        for entry in manifest.get("NSPrivacyCollectedDataTypes", [])
        if entry.get("NSPrivacyCollectedDataTypeLinked") is True
        and entry.get("NSPrivacyCollectedDataTypeTracking") is False
        and "NSPrivacyCollectedDataTypePurposeAppFunctionality" in entry.get("NSPrivacyCollectedDataTypePurposes", [])
    }
    if manifest.get("NSPrivacyTracking") is not False or declared != expected:
        raise ValueError("The main privacy manifest differs from the published App Privacy declarations.")
    print("Main iOS privacy manifest contains the published first-party data disclosures.")


def verify_package(path, bundle_id, build_number, app_store=False):
    with ZipFile(path) as archive:
        candidates = [
            name for name in archive.namelist()
            if name.startswith("Payload/") and name.endswith(".app/Info.plist")
            and name.count("/") == 2
        ]
        if len(candidates) != 1:
            raise ValueError("IPA must contain one top-level iPhone app plist.")
        app_path = candidates[0].rsplit("/", 1)[0]
        info = plistlib.loads(archive.read(candidates[0]))

        for field, expected in (
            ("CFBundleIdentifier", bundle_id),
            ("CFBundleVersion", build_number),
        ):
            if info.get(field) != expected:
                raise ValueError(f"{field} is {info.get(field)!r}; expected {expected!r}.")
        executable = info.get("CFBundleExecutable")
        if not isinstance(executable, str) or executable in ("", ".", "..") or "/" in executable or "\\" in executable:
            raise ValueError("IPA must name a valid main executable.")
        if not archive.getinfo(app_path + "/main.jsbundle").file_size:
            raise ValueError("IPA is missing the embedded JavaScript bundle for an offline launch.")
        scenes = info.get("UIApplicationSceneManifest", {}).get("UISceneConfigurations", {})
        if not any(scene.get("UISceneDelegateClassName") for scene in scenes.get("UIWindowSceneSessionRoleApplication", [])):
            raise ValueError("IPA must use a scene delegate to launch on iOS 27.")
        verify_signed_entitlements(archive, app_path + "/" + executable, bundle_id)
        if app_store:
            verify_privacy_manifest(archive, app_path)

    print(f"{path.name}: Build {build_number}, bundle ID, embedded JavaScript, scene delegate and Apple login entitlement verified.")


if __name__ == "__main__":
    bundle_id = os.environ["TRADE_HELPER_BUNDLE_ID"]
    build_number = os.environ["TRADE_HELPER_BUILD_NUMBER"]
    packages = list(Path("build/ios/ipa").glob("*.ipa"))
    if not packages:
        raise SystemExit("No signed iOS IPA was exported.")
    for package in packages:
        try:
            verify_package(package, bundle_id, build_number, app_store="--app-store" in sys.argv)
        except (BadZipFile, KeyError, OSError, ValueError, plistlib.InvalidFileException) as error:
            raise SystemExit(f"{package.name}: {error}") from error
