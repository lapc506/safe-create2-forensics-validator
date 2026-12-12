# Reproducible CI/runtime image based on the official Foundry container.
# Source: https://github.com/foundry-rs/foundry/pkgs/container/foundry
FROM ghcr.io/foundry-rs/foundry:latest
WORKDIR /workspace
COPY . .
RUN forge --version && forge build
ENTRYPOINT ["forge"]
CMD ["test", "-vvv"]
