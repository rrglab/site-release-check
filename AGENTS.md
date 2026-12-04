# Agent entry point

Site Release Check verifies that expected content is publicly served after an independently authorized deployment. It does not deploy or prove authorization.

## Quick start

Use Node.js 18 or later. No dependencies or credentials are needed for the bundled tests.

```sh
git clone https://github.com/rrglab/site-release-check.git
cd site-release-check
npm test
```

## Check an authorized site

Read [README.md](README.md) and use [the sample contract](examples/contract.json) as a template. Write a separate contract for the approved origin with relative routes and positive content assertions or expected SHA-256 digests. Then run:

```sh
node sitecheck.mjs path/to/contract.json
```

Require both exit code 0 and `passed: true`. Exit 1 means verification failed; exit 2 means the contract is invalid or unreadable. Report the tested revision, result, and any skips. Do not use arbitrary URLs or weaken assertions to obtain a pass. Keep contracts and receipts private when they identify sensitive routes.
