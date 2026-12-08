# MCP usage measurement

Deploy privacy page before enabling the Worker binding. Keep Worker logs and traces disabled. Local CLI remains untracked. Preview/CI must not write to production dataset. Each recognized JSON-RPC initialize, tools/list or validated check/fix attempt produces one fixed-category datapoint; successful checks can report issues, and successful fixes may be no-ops. Counts are not users, nor necessarily human activity. Failed calls are separate. HTTP probes, ping, notifications and unknown tools are excluded.

Cloudflare Workers Analytics Engine (legacy SQL API):
```sql
SELECT blob1 AS event, SUM(_sample_interval * double1) AS operations
FROM harakah_mcp_usage
WHERE timestamp >= NOW() - INTERVAL '1' DAY
GROUP BY event
ORDER BY operations DESC
```
Use weighted sums because sampling is possible. Check actual dashboard dataset and use a read-only token if needed. No request identities or payloads are included. A dataset appears after its first event. Deploy via Wrangler from mcp/ after the full test suite passes and privacy updates are live; verify synthetic check and fix, query the dataset, and compare overall worker invocation metrics. Roll back Worker to previous version if functional regression. Do not enable logs to troubleshoot user code.
