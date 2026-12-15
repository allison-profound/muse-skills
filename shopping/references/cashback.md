<!-- muse-cashback-offers-only:start -->
# Cashback offers

- Run `shopping cashback` to look up saved public cashback rates and conditions for a US store. This command cannot check the user's cashback account or activate offers.

- Set `--merchant` to the store's name or domain.

- Leave out `--provider` to get results for all cashback providers supported by this command. To check only one cashback provider, set `--provider` to its ID from the results, such as `rakuten-us`.

```sh
/opt/hatch/bin/shopping cashback --merchant gap.com
```

- Quote a cashback rate as current only when the cashback provider's result has `availability: available` and `freshness: fresh`. For `stale` or `expired` rates, include the local fetch time from `snapshot.snapshot_fetched_at.user_local` when present and say the rate may no longer apply. Missing results or unknown statuses do not mean zero cashback.

- Include each cashback rate's conditions and `source_url` link. Do not promise the user cashback on their purchase just because a cashback provider lists an offer for the store.
<!-- muse-cashback-offers-only:end -->
