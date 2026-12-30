// Server-only. The dispatch token starts the GitHub Action. It must never
// reach the browser or carry a NEXT_PUBLIC_ prefix.

export type GithubDispatchConfig = {
  token: string;
  repository: string;
  workflow: string;
  ref: string;
};

export function githubDispatchConfig(): GithubDispatchConfig | null {
  const token = process.env.GITHUB_DISPATCH_TOKEN?.trim() ?? "";
  const repository = process.env.GITHUB_REPOSITORY?.trim() || "claudiafarkas/weekly-signal-eli5";
  const workflow = process.env.GITHUB_WORKFLOW_FILE?.trim() || "weekly-gazette.yml";
  const ref = process.env.GITHUB_DISPATCH_REF?.trim() || "main";
  if (!token || !repository.includes("/")) {
    return null;
  }
  return { token, repository, workflow, ref };
}

export async function dispatchWeeklyWorkflow(
  config: GithubDispatchConfig,
  action: "draft" | "send" = "draft",
): Promise<void> {
  const response = await fetch(
    `https://api.github.com/repos/${config.repository}/actions/workflows/${encodeURIComponent(config.workflow)}/dispatches`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${config.token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: config.ref, inputs: { action } }),
    },
  );
  if (response.status !== 204) {
    throw new Error(`GitHub refused the dispatch (${response.status})`);
  }
}
