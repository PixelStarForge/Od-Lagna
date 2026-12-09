import { Metadata } from "next";
import { ContributeClient } from "../../components/ContributeClient";
import { getAllContributors } from "../../lib/content-loader";

export const metadata: Metadata = {
  title: "Contribute — Od-Lagna Re:Zero Q&A Archive",
  description:
    "Suggest new author Q&A entries, submit translation corrections, provide primary sources, or ask questions via GitHub Issues.",
};

export default function ContributePage() {
  const contributors = getAllContributors();
  return <ContributeClient initialContributors={contributors} />;
}
