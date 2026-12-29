export const files = [
  { name: "notes.md", status: "Done" },
  { name: "report.pdf", status: "Review" },
  { name: "counts.csv", status: "Review" },
];

export const demoScenes = [
  {
    command: "ls",
    output: files
      .map((file) => file.name)
      .sort()
      .join("  "),
  },
  {
    command: 'hexis schema set . "project TEXT, status TEXT" --json',
    output:
      '{"fields":[{"name":"project","type":"TEXT"},{"name":"status","type":"TEXT"}],"version":1}',
  },
  {
    command: files
      .map((file) => `hexis set ${file.name} project=Atlas status=${file.status}`)
      .join("\n"),
    output: "",
  },
  {
    command: `hexis query . "SELECT id, status FROM files WHERE project = 'Atlas' AND status = 'Review' ORDER BY id"`,
    output: "id\t\tstatus\ncounts.csv\tReview\nreport.pdf\tReview\n2 row(s)",
  },
];

// The Atlas scenes above are shared by the optional design previews.
export const reefFiles = [
  { id: "counts.csv", status: "Review" },
  { id: "notes.md", status: "Done" },
  { id: "report.pdf", status: "Review" },
];

export const reefSetup = [
  'hexis schema set . "project TEXT, status TEXT"',
  ...reefFiles.map(({ id, status }) => `hexis set ${id} project=Reef status=${status}`),
];

export const reefQueries = [false, true].map((review) => ({
  count: reefFiles.filter((file) => !review || file.status === "Review").length,
  condition: review ? " AND status = 'Review'" : "",
}));
