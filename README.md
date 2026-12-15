# @reportei/n8n-nodes-flux

n8n nodes for [Flux](https://flux.reportei.com): create, schedule, review and publish social media posts, and react to what happens to them.

## Nodes

**Flux Trigger** subscribes to a Flux event when the workflow is activated and unsubscribes when it is deactivated. Every delivery is checked against the `Flux-Signature` header.

| Event | When |
|---|---|
| `post.published` | A post went live |
| `post.failed` | The network rejected a post |
| `post.not_published` | A post reached its time without being published |
| `post.scheduled` | A post was scheduled |
| `post.created` | A post was created |
| `post.updated` | Caption, date, format or published link changed |
| `post.deleted` | A post was deleted |
| `post.review_decided` | A reviewer approved or requested changes |
| `integration.disconnected` | A social account lost its connection |
| `integration.reconnected` | A social account was connected again |

**Flux** runs one of these operations:

| Resource | Operation | Endpoint |
|---|---|---|
| Post | Create | `POST /api/v1/posts` (downloads the media URLs first) |
| Post | Get | `GET /api/v1/posts/{id}` |
| Post | Update | `PATCH /api/v1/posts/{id}` |
| Post | Review | `POST /api/v1/posts/{id}/reviews` |
| Post | Publish Now | `POST /api/v1/posts/group/{id}/publish` |
| Media | Upload | `POST /api/v1/media` |
| Media | Get | `GET /api/v1/media/{id}` |

## Installation

On self-hosted n8n: **Settings → Community Nodes → Install**, then enter `@reportei/n8n-nodes-flux`.

## Credentials

Create an API key on the [API Tokens](https://flux.reportei.com/company/edit/api) page of your Flux account settings, with the scopes your workflows need (`posts:read`, `posts:update`, `reviews:create`, `integrations:read`). The **Base URL** field exists only to point at a test environment.

## Development

```bash
npm install --ignore-scripts
npm run build
```

`--ignore-scripts` skips the native build of `isolated-vm`, a dependency of `n8n-workflow` that type checking does not need.

To try the package locally, mount `dist/` into `/home/node/.n8n/custom/n8n-nodes-flux` of an `n8nio/n8n` container and restart it.

## Releasing

1. Bump `version` in `package.json`.
2. Push a tag with the same version: `git tag v0.1.0 && git push origin v0.1.0`.
3. The **Publish to npm** workflow builds and publishes with provenance. It needs the `NPM_TOKEN` secret, an npm automation token with publish rights on the `@reportei` organization.
