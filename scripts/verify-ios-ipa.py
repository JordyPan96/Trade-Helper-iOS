import os
import plistlib
from pathlib import Path
from zipfile import BadZipFile, ZipFile


def verify_package(path, bundle_id, build_number):
    with ZipFile(path) as archive:
        candidates = [
            name for name in archive.namelist()
            if name.startswith("Payload/") and name.endswith(".app/Info.plist")
            and name.count("/") == 2
        ]
        if len(candidates) != 1:
            raise ValueError("IPA must contain one top-level iPhone app plist.")
        info = plistlib.loads(archive.read(candidates[0]))

    for field, expected in (
        ("CFBundleIdentifier", bundle_id),
        ("CFBundleVersion", build_number),
    ):
        if info.get(field) != expected:
            raise ValueError(f"{field} is {info.get(field)!r}; expected {expected!r}.")
    print(f"{path.name}: iOS bundle ID and build number {build_number} verified.")


if __name__ == "__main__":
    bundle_id = os.environ["TRADE_HELPER_BUNDLE_ID"]
    build_number = os.environ["TRADE_HELPER_BUILD_NUMBER"]
    packages = list(Path("build/ios/ipa").glob("*.ipa"))
    if not packages:
        raise SystemExit("No IPA was exported for TestFlight.")
    for package in packages:
        try:
            verify_package(package, bundle_id, build_number)
        except (BadZipFile, OSError, ValueError, plistlib.InvalidFileException) as error:
            raise SystemExit(f"{package.name}: {error}") from error
