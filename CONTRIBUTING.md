# Contributing

Start with a reproducible issue or a small pull request. Include the affected client, expected behavior and steps to verify the change. Use synthetic course data and follow [the course format](spec/README.md). Keep credentials, databases, progress files and proprietary course material out of contributions.

Run the relevant checks from the repository root with Node 22+, Python 3 and stable Rust.

    node --test tests/*.test.mjs
    cargo test --locked --manifest-path server/Cargo.toml
    cargo build --locked --manifest-path server/Cargo.toml
    python3 server/tests/api.py

For interface changes, test mobile and desktop widths and restart offline. Browser checks are described in the README. Contributions must be yours to share under the MIT license. Preserve third-party license notices. See [security reporting](SECURITY.md) for sensitive issues.
