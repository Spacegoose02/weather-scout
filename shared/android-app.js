// The Weather Scout Android app attached to this project's GitHub releases.
// Anyone can host Weather Scout and the same APK works with every server, so
// every server vouches for that APK in /.well-known/assetlinks.json out of the
// box. Then the app opens full screen (no browser bar) without each family
// pasting a fingerprint.
//
// After the first signed release build, copy the "Signing fingerprint" from the
// Android app workflow's summary into certSha256 below. A server can still add
// its own fingerprints (an APK it built itself) with ANDROID_CERT_SHA256.
export const RELEASE_ANDROID_APP = {
  packageName: 'app.weatherscout.android',
  certSha256: ['5D:39:7E:C1:1D:18:C7:05:74:8F:A8:E3:E6:AF:AA:CA:FF:1D:FF:61:42:D2:A7:4C:5C:50:5C:D5:FB:93:54:68'],
};

export const parseFingerprints = (v) => String(v || '').split(/[\s,]+/).map((f) => f.trim().toUpperCase()).filter(Boolean);
