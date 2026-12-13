# Reproducible CI/runtime image based on the official Foundry container.
# Source: https://github.com/foundry-rs/foundry/pkgs/container/foundry
# Build context is the repo root; the Foundry project lives in contracts/
# (bounded context), which becomes the image workdir so the forge
# ENTRYPOINT keeps working unchanged.
FROM ghcr.io/foundry-rs/foundry:v1.10.1
WORKDIR /workspace/contracts
COPY --chown=1000:1000 contracts ./
RUN forge --version && forge soldeer install && forge build
ENTRYPOINT ["forge"]
CMD ["test", "-vvv"]
