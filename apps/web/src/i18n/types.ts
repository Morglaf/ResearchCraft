export type LocaleCode = "fr" | "en" | "de" | "es" | (string & {});

export type MessageTree = {
  [key: string]: string | MessageTree;
};

export type Messages = {
  app: {
    brand: string;
    tagline: string;
    lede: string;
    logoAlt: string;
  };
  footer: {
    github: string;
  };
  search: {
    placeholder: string;
    button: string;
    searching: string;
    empty: string;
    results: string;
    resultCount: string;
    exportBibtex: string;
    fused: string;
    favorite: string;
  };
  tabs: {
    results: string;
    library: string;
    sources: string;
    help: string;
  };
  help: {
    title: string;
    intro: string;
    searchTitle: string;
    searchBody: string;
    filtersTitle: string;
    filtersBody: string;
    sourcesTitle: string;
    sourcesBody: string;
    profilesTitle: string;
    profilesBody: string;
    remoteTitle: string;
    remoteBody: string;
    privacyTitle: string;
    privacyBody: string;
  };
  filters: {
    heading: string;
    yearMin: string;
    yearMax: string;
    language: string;
    author: string;
    docType: string;
    format: string;
    source: string;
    sortBy: string;
    relevance: string;
    yearDesc: string;
    yearAsc: string;
    sortTitle: string;
    clear: string;
    any: string;
  };
  library: {
    favorites: string;
    history: string;
    noFavorites: string;
    noHistory: string;
  };
  sources: {
    title: string;
    builtins: string;
    custom: string;
    add: string;
    edit: string;
    remove: string;
    import: string;
    importUrl: string;
    importUrlPlaceholder: string;
    importUrlAction: string;
    update: string;
    remoteVersion: string;
    remoteMissing: string;
    bridgeOn: string;
    bridgeOff: string;
    installScript: string;
    export: string;
    save: string;
    cancel: string;
    test: string;
    enabled: string;
    disabled: string;
    kind: string;
    transport: string;
    urlTemplate: string;
    proxyUrl: string;
    listPath: string;
    extractJson: string;
    script: string;
    scriptWarning: string;
    testQuery: string;
    testOk: string;
    testFail: string;
    lede: string;
    noCustom: string;
  };
  theme: {
    light: string;
    dark: string;
    system: string;
    label: string;
  };
  lang: {
    label: string;
    auto: string;
  };
  errors: {
    searchFailed: string;
    corsHint: string;
    corsHintRemote: string;
    userProxyUnavailable: string;
    nativeUnavailable: string;
    remoteImportFailed: string;
  };
};
