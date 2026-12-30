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

Create an API key on the [API Tokens](https://flux.reportei.com/company/edit/api) page of your Flux account settings, with the scopes your workflows need (see the table below). The **Base URL** field exists only to point at a test environment.

| Scope | Needed for |
|---|---|
| `projects:read` | The project lists |
| `integrations:read` | The account list and the account events of the trigger |
| `posts:read` | Post: Get, Publish Now, and the post events of the trigger |
| `posts:create` | Post: Create |
| `posts:update` | Post: Update and Publish Now |
| `media:write` | Media: Upload and Get, and Post: Create with media URLs |
| `reviews:read` | The review group list |
| `reviews:create` | Post: Review |

## Example

Schedule a post and get a message when it goes live:

1. In one workflow, add **Flux** with **Post: Create**. Choose the project and the accounts, set **Action** to **Schedule**, fill in **Publish At**, and add **Caption** and **Media URLs** under **Additional Fields**.
2. In another workflow, add **Flux Trigger** with the **Post Published** event, connect it to Slack, email or any other node, and activate the workflow.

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
3. The **Publish to npm** workflow builds and publishes with provenance. It authenticates through npm trusted publishing, so there is no token to store: the package settings on npm must list this repository and `publish.yml` as a trusted publisher.
