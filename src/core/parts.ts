/** "a, b and c". */
export const listed = (names: readonly string[]) => new Intl.ListFormat("en-GB").format(names);

/** A part's name as a person reads it: without the prop's name, which each begins with. */
export const partName = (part: string, object: string) => (part.toLowerCase().startsWith(`${object.toLowerCase()}_`) ? part.slice(object.length + 1) : part);
