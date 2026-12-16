export type TagKind = 'measured' | 'estimated' | 'literature' | 'dummy' | 'illustrative';

/**
 * What each data quality means to a reader. The stored values keep their v1 names; only the words change.
 * - measured: data from the mine itself.
 * - literature: a published standard, regulation or study.
 * - dummy: a typical planning value used across the industry, to replace with your own.
 * - estimated: our estimate for this mine, from its coalfield, output or a model choice.
 */
export const TAG_LABELS: Record<TagKind, string> = {
  measured: 'Mine data',
  estimated: 'Estimated',
  literature: 'Published',
  dummy: 'Industry standard',
  illustrative: 'Illustrative inputs',
};

export interface TagProps {
  /** A data quality value, or `illustrative` for the page-level "Illustrative inputs" tag. */
  kind: TagKind;
}

export function Tag({ kind }: TagProps) {
  const size = kind === 'illustrative' ? ' tag-large' : '';
  return <span className={`tag tag-${kind}${size}`}>{TAG_LABELS[kind]}</span>;
}
