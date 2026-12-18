# Contribute to Muninn

Muninn is unversioned pre-alpha software. Discuss major changes to behavior, storage,
protocols, or package boundaries before you start. For security issues, follow the
[private reporting process](SECURITY.md#report-a-vulnerability).

## Prepare a change

1. Create a branch from `main`.
2. [Install dependencies and run Muninn locally](docs/development.md).
3. Check the [product principles](docs/principles.md) and [architecture](docs/architecture.md) that apply to your change.
4. For a behavior change, write a focused test first.
5. Keep the change small. Follow the [existing code structure](docs/architecture.md#where-the-code-lives).
6. Update the affected guides in the [documentation index](docs/README.md).

For database changes, follow the [migration guide](migrations/README.md).

## Write documentation

Keep the README short. Give each task or concept its own page under `docs/`.
Use short, direct sentences and one action per step. Keep technical names consistent.
Put commands in fenced shell blocks. Use annotated ASCII trees for directory layouts.
When a flow is easier to follow visually, add a Mermaid diagram and explain it in words.

## Open a pull request

Run the [project checks](docs/development.md#run-the-checks), including the image build
for Docker changes. Check links, examples, and diagrams that you changed.
Open a pull request against `main`. Explain what changed, why it matters, and how you verified it.
Do not push directly to `main`.
