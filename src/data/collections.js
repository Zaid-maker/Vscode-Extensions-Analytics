// Marketplace queries used by the scheduled snapshot job.
export const COLLECTIONS = [
  {
    slug: 'most-installed-extensions',
    category: null,
    sortBy: 4, // SortBy.INSTALL_COUNT
    pageSize: 20,
  },
  {
    slug: 'trending-extensions-this-week',
    category: null,
    sortBy: 8, // SortBy.TRENDING_WEEKLY
    pageSize: 20,
  },
  {
    slug: 'best-java-extensions',
    extensionIds: [
      'redhat.java',
      'vscjava.vscode-java-pack',
      'vscjava.vscode-java-debug',
      'vscjava.vscode-java-test',
      'vscjava.vscode-java-dependency',
      'vscjava.vscode-maven',
      'vscjava.vscode-gradle',
      'vscjava.vscode-spring-initializr',
      'vmware.vscode-spring-boot',
      'vmware.vscode-boot-dev-pack',
      'georgewfraser.vscode-javac',
      'Oracle.oracle-java',
    ],
    sortBy: 4, // SortBy.INSTALL_COUNT
    pageSize: 10,
  },
  {
    slug: 'best-yaml-extensions',
    extensionIds: [
      'redhat.vscode-yaml',
      'ms-kubernetes-tools.vscode-kubernetes-tools',
      'ms-azure-devops.azure-pipelines',
      'redhat.ansible',
      'vmware.vscode-concourse',
      'vmware.vscode-manifest-yaml',
      '42Crunch.vscode-openapi',
      'wholroyd.jinja',
      'samuelcolvin.jinjahtml',
      'bierner.markdown-yaml-preamble',
    ],
    sortBy: 4, // SortBy.INSTALL_COUNT
    pageSize: 10,
  },
  {
    slug: 'best-linter-extensions',
    category: 'Linters',
    sortBy: 4, // SortBy.INSTALL_COUNT
    pageSize: 10,
  },
  {
    slug: 'recently-updated-extensions',
    category: null,
    sortBy: 12, // SortBy.LAST_UPDATED
    pageSize: 20,
  },
  {
    slug: 'best-formatter-extensions',
    category: 'Formatters',
    sortBy: 4, // SortBy.INSTALL_COUNT
    pageSize: 10,
  },
];
