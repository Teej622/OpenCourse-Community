# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS ui
WORKDIR /src
COPY . .
RUN node deploy/package.mjs /dist

FROM rust:1-bookworm AS build
WORKDIR /src/server
COPY server/ .
RUN cargo build --locked --release --bin opencourse

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl python3 \
 && rm -rf /var/lib/apt/lists/* && install -d -o 10001 -g 10001 -m 0700 /data && touch /data/.initialized
WORKDIR /app
COPY --from=build /src/server/target/release/opencourse /app/opencourse
COPY --from=ui /dist/public/ /app/public/
COPY deploy/backup.py /app/backup.py
ENV OC_KEY_PATH=/data/email.key OC_BIND=0.0.0.0:3910 OC_STATIC_DIR=/app/public DATABASE_URL=sqlite:///data/opencourse.db?mode=rwc
USER 10001:10001
STOPSIGNAL SIGINT
EXPOSE 3910
HEALTHCHECK --interval=15s --timeout=4s --start-period=8s --retries=3 CMD curl -fsS http://127.0.0.1:3910/health || exit 1
ENTRYPOINT ["/app/opencourse"]
