import { SARAFA_NOTE_PREFIX } from "@/lib/sarafaRate";

// SarafaRate's only condition for using their feed is a visible credit link
// wherever the number appears — render this next to any rate that came from it.
const SarafaCredit = ({ rate, className = "" }: { rate: { notes?: string | null } | null | undefined; className?: string }) => {
  if (!rate?.notes?.startsWith(SARAFA_NOTE_PREFIX)) return null;
  return (
    <a
      href="https://sarafarate.com/"
      target="_blank"
      rel="noopener noreferrer"
      className={`underline whitespace-nowrap ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      Rate: SarafaRate
    </a>
  );
};

export default SarafaCredit;
