# Security Review - The beacher cafe
_last reviewed: December 2026

###Scanning
-Trivy (Filesystem) and Snyk (DEPENDENCIES)
-WHY BOTH:
Both uses a different vulnerabilities database
, Trivy is opensource with vulnerabvilities scannings with depedencies, image scanners, and configuration files,
while snyk is commercial security platform that integrates with CI/CD pipeline,
since it offers a automation workflows pulll requests, and vulnerability managements
Trivy and Snyk rated some of the same bugs differently. Trivy said high, Snyk said critical.
Trivy rated react-router/vite as HIGH (0 CRITICAL), but Snyk rated two of the same issues as CRITICAL

## Baseline findings
| Package | Severity | Runtime or build | Action |
|---|---|---|---|
| axios | High | Runtime | Upgraded to 1.21 |
| vite | Critical | Build | Upgraded to 7.3.8 |

## Triage approach
I triaged by reachability, not just severity label. Axios and react-router are runtime depedencies that goes on runtime so those where to
be priotised. the other vulnerabilities vite/browserslist/autoprefixer are build-time tooling
not reachable by a remote attacker against the deployed site
so lower real risk, though I patched them anyway to reach a clean baseline.


## Accepted risks
- minimatch via nodemon (moderate, dev only):
- since the minimatch runs on dev-only and never ships to production.
## Gate policy
- High/critical findings fail the build.
- main is protected; merges need passing checks.

## Supply chain
- esbuild install script approved: since now Npm blocks packages from running code during install,
- since that's a common supply chain attack.
- CI actions pinned to versions.
