# GitHub Actions workflows

| Workflow | File | Runs on |
|---|---|---|
| Microservices CI | `microservices-ci.yml` | Changes under `Services/**` |
| Deploy to GCP | `deploy.yml` | See the workflow's `on:` block |
| Terraform | `terraform.yml` | Changes under `infra/terraform/**` |

The legacy `Server/` (Express/MongoDB) pipeline, `server-ci.yml`, was removed together with the legacy server. `Server/` is being rebuilt as a monolithic copy of `Services/`; add a CI workflow for it once it has a test suite.
