# A private Bitcoin test chain that makes its own blocks.
FROM bitcoin/bitcoin:32.1
COPY --chmod=755 start.sh /usr/local/bin/start-chain
RUN mkdir -p /data && chown bitcoin:bitcoin /data
USER bitcoin
# Reachable from the other services, which know the password.
ENV SKYJAR_BITCOIND_BIND="0.0.0.0 ::" SKYJAR_BITCOIND_ALLOW="0.0.0.0/0 ::/0"
EXPOSE 18443
ENTRYPOINT []
CMD ["start-chain"]
