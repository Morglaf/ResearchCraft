type Props = {
  t: (key: string, vars?: Record<string, string | number>) => string;
};

export function HelpPage({ t }: Props) {
  return (
    <section className="help">
      <h2>{t("help.title")}</h2>
      <p>{t("help.intro")}</p>

      <h3>{t("help.searchTitle")}</h3>
      <p>{t("help.searchBody")}</p>

      <h3>{t("help.filtersTitle")}</h3>
      <p>{t("help.filtersBody")}</p>

      <h3>{t("help.sourcesTitle")}</h3>
      <p>{t("help.sourcesBody")}</p>

      <h3>{t("help.profilesTitle")}</h3>
      <p>{t("help.profilesBody")}</p>

      <h3>{t("help.remoteTitle")}</h3>
      <p>{t("help.remoteBody")}</p>

      <h3>{t("help.privacyTitle")}</h3>
      <p>{t("help.privacyBody")}</p>
    </section>
  );
}
