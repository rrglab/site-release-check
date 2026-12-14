# Site Release Check

Verify that the **expected version actually reached a website**, not just that a deployment command succeeded. A provider-neutral adaptation of REHT Research Group's production readback checks.

Requires Node.js 18+. No dependencies, installation scripts, hosting credentials, or deploy integration.

```sh
git clone https://github.com/rrglab/site-release-check.git
cd site-release-check
npm test
```

The bundled tests use local fixtures and need no credentials. [The example contract](examples/contract.json) is a template, not an offline demo. Running it as written sends an HTTP GET to example.com.

Agents: start with [AGENTS.md](AGENTS.md).

For an agent: create a separate contract JSON before deployment, with the intended origin, relative routes, and concrete content requirements. Each route requires a positive literal text assertion (contains) or a SHA-256 digest of the expected response bytes. Optional absent assertions reject old content; optional contentType checks the media type. Absence alone is not release evidence. After an independently authorized deployment, run the checker and require exit code 0 and passed:true. Exit 1 means verification failed; exit 2 means an invalid or unreadable contract. Do not weaken checks to obtain a pass.

The checker performs bounded, read-only HTTP GET requests, rejects redirects and non-200 responses, limits response bodies to 8 MiB, and records the contract digest, per-route status, body digest and failure reasons. A matching digest gives stronger evidence than a text marker alone. It does not store response bodies or expected text in the receipt. Keep contracts and receipts private if they identify sensitive routes.

Use only trusted contracts for sites you are authorized to query. This is not an SSRF sandbox; do not expose it as a public service that accepts arbitrary URLs. HTTP readback is not proof of a deployment's provenance, browser behavior, authorization or customer value. No DNS, production deployment, hosting creation or provider-specific configuration is performed.

[RSAL 1.0](LICENSE), source-available.

## Licensing (prospective)
[RSAL 1.0](LICENSE): up to two commercial human users free; from the third a commercial license is required for RSAL-covered material. AI agents do not count. Prior Apache-2.0 grants and third-party terms remain valid. [Paid subscriptions](https://github.com/rrglab/rrglab/blob/main/COMMERCIAL-SUBSCRIPTION-POLICY.txt).
