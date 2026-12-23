// The keys of the English messages with any text: a Thai file that misses or adds a key fails the type check.
export type SameKeys<T> = {
  [Key in keyof T]: T[Key] extends string ? string : SameKeys<T[Key]>;
};
