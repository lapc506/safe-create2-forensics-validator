# Reproducible CI/runtime image based on the official Foundry container.
# Source: https://github.com/foundry-rs/foundry/pkgs/container/foundry
FROM ghcr.io/foundry-rs/foundry:latest
WORKDIR /workspace
COPY --chown=1000:1000 . .
RUN forge --version && forge soldeer install && forge build
ENTRYPOINT ["forge"]
CMD ["test", "-vvv"]
