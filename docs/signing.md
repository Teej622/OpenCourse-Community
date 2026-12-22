# Signed catalog releases

A pinned source requires a valid Ed25519 signature over the catalog digest and revision. The catalog records the SHA-256 of each course file. The client also validates every package before installing it. An unpinned source checks file integrity against its catalog but cannot identify its publisher. The default OpenCourse repository has a built-in key in library.mjs. Other existing sources start unpinned.

## Publish

Use Node.js 22 or later. Create a private directory outside every code and content checkout. Choose a separate signing key for each independent repository. Run these commands from the repository root, substituting real paths.

```sh
node tools/sign.mjs keygen /private/location/library.pem
node tools/publish.mjs ../courses "My courses" "Updated practice sets"
node tools/sign.mjs sign /private/location/library.pem ../courses
```

Key generation prints the **public key** as padded Base64. The **private file** is unencrypted PKCS#8 PEM. The tool requests mode 0600 for new keys. Restrict access using OS permissions or ACLs, protect backups and keep private keys out of Git and build artifacts. Never send a private key to a student or enter it in the app.

For later releases reuse the private key and preserve the preceding signature.json. Bump changed course versions, publish, then sign. Each signing increments the revision. Review the files before signing. Commit repository.json, signature.json and the packages in a single change. Preserve the exact bytes including whitespace and line endings. Hosts must serve files directly and allow browser reads. Never reset the revision for the same key.

## Subscribe

Obtain the 44-character public key from the publisher over an independent trusted channel. In Courses → Sources add the repository with that key. Check the verified revision and compare it with a current release announcement. A missing or invalid proof, unsupported Ed25519 implementation, older revision or conflicting digest for a previously seen revision blocks the refresh. Previously installed content remains available.

Disconnecting a source or clearing site storage removes its local trust history. Reconnecting a community source without the key accepts unverified releases. The default repository always uses its built-in key. For key changes, independently authenticate the replacement key, then reconnect with that key. Check the revision again. If a private key is compromised, stop installing updates until you have verified a replacement out of band.

## Wire format

The UTF-8 signature.json object contains only a positive safe integer `revision` and a canonical padded Base64 string `signature` encoding 64 bytes. Use a 32-byte raw public key. The exact signed UTF-8 message consists of `OpenCourse catalog v1`, the decimal revision and the lowercase SHA-256 hex digest of the exact repository.json bytes, each followed by a single LF byte, including the last line.

Signatures authenticate control of the pinned key. They do not prove factual accuracy or first-use freshness. They do not enforce a specific hosting domain. An older release could be replayed on a new device or after clearing trust data. A trusted signer can also publish a new revision containing older courses. Keep version checks enabled and review release notes.
