# One Lightning node. Skyjar runs two of them: the provider's, and the test
# wallet that plays everyone else.
FROM rust:1.94.1-slim-bookworm AS build
RUN apt-get update && apt-get install -y --no-install-recommends build-essential
WORKDIR /build
# Dependencies first. They take minutes to build and rarely change.
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && cargo build --release --locked && rm -r src
COPY src src
RUN touch src/main.rs && cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
RUN useradd --system skyjar && mkdir /data && chown skyjar /data
COPY --from=build /build/target/release/skyjar-lightning /usr/local/bin/
USER skyjar
ENV SKYJAR_LN_DIR=/data SKYJAR_LN_LISTEN=[::]:9735 SKYJAR_LN_HTTP=[::]:8787
EXPOSE 8787 9735
CMD ["skyjar-lightning"]
