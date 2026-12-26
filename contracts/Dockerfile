# check=skip=FromPlatformFlagConstDisallowed
#
# Builds the contract to the same bytes on every machine:
#
#   docker build --output contracts/target/wasm32v1-none/release contracts
#   shasum -a 256 contracts/target/wasm32v1-none/release/skyjar.wasm
#
# Cargo works the platform it runs on into the order of the functions. So the
# same source and the same tools give one hash on a Mac and another on Linux.
# The contract on testnet comes from here: Linux on x86-64.
FROM --platform=linux/amd64 rust:1.94.1-slim-bookworm@sha256:cf9dd0ec73e75f827fe59123fff9dc65af1a1c8363c3c31ee8d7f8ad0b6a5fb2 AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libdbus-1-3 libudev1 && rm -rf /var/lib/apt/lists/*
RUN curl -fsSLo cli.tgz https://github.com/stellar/stellar-cli/releases/download/v27.0.0/stellar-cli-27.0.0-x86_64-unknown-linux-gnu.tar.gz \
  && echo "357bf712f6353c28cd33c794402a3c87231757a5b305e6ef1604365af4fdd556  cli.tgz" | sha256sum -c - \
  && tar xzf cli.tgz -C /usr/local/bin && rm cli.tgz
RUN rustup target add wasm32v1-none
WORKDIR /contracts
COPY Cargo.toml Cargo.lock ./
COPY skyjar skyjar
RUN stellar contract build --package skyjar --locked

FROM scratch
COPY --from=build /contracts/target/wasm32v1-none/release/skyjar.wasm /
