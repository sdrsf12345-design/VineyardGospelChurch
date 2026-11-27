// Local-only stand-in for the Supabase client. Not used by the deployed Function.
const clone = (rows) => rows.map((row) => structuredClone(row));

class Query {
  constructor(store, table) {
    this.store = store;
    this.table = table;
    this.filters = [];
    this.orderings = [];
    this.take = null;
    this.slice = null;
    this.mutation = null;
    this.conflict = 'id';
  }

  select(columns) {
    this.columns = columns;
    return this;
  }

  insert(row) { this.mutation = { kind: 'insert', rows: [].concat(row) }; return this; }
  upsert(row, options) {
    this.mutation = { kind: 'upsert', rows: [].concat(row) };
    this.conflict = options?.onConflict ?? 'id';
    return this;
  }

  update(values) { this.mutation = { kind: 'update', values }; return this; }
  delete() { this.mutation = { kind: 'delete' }; return this; }
  eq(key, value) { this.filters.push((row) => row[key] === value); return this; }
  in(key, values) { this.filters.push((row) => values.includes(row[key])); return this; }
  gte(key, value) { this.filters.push((row) => row[key] >= value); return this; }
  lte(key, value) { this.filters.push((row) => row[key] <= value); return this; }
  order(key, options) { this.orderings.push({ key, ascending: options?.ascending !== false }); return this; }
  limit(n) { this.take = n; return this; }
  range(from, to) { this.slice = { from, to }; return this; }

  matched() {
    const rows = this.store[this.table].filter((row) => this.filters.every((f) => f(row)));
    if (this.orderings.length) {
      const keys = this.orderings;
      rows.sort((a, b) => {
        for (const { key, ascending } of keys) {
          if (a[key] === b[key]) continue;
          return (a[key] > b[key] ? 1 : -1) * (ascending ? 1 : -1);
        }
        return 0;
      });
    }
    if (this.take !== null) return rows.slice(0, this.take);
    if (this.slice) return rows.slice(this.slice.from, this.slice.to + 1);
    return rows;
  }

  projected(rows) {
    if (!this.columns || this.columns === '*') return clone(rows);
    const keys = this.columns.split(',').map((k) => k.trim());
    return rows.map((row) => Object.fromEntries(keys.map((k) => [k, row[k]])));
  }

  async run() {
    const rows = this.store[this.table];
    if (!this.mutation) return { data: this.projected(this.matched()), error: null };

    if (this.mutation.kind === 'insert' || this.mutation.kind === 'upsert') {
      const written = [];
      for (const incoming of this.mutation.rows) {
        const existing = rows.find((row) => row[this.conflict] === incoming[this.conflict]);
        if (existing) {
          if (this.mutation.kind !== 'upsert') {
            return { data: null, error: { code: '23505', message: 'duplicate key' } };
          }
          Object.assign(existing, incoming);
          written.push(existing);
        } else {
          const created = structuredClone(incoming);
          rows.push(created);
          written.push(created);
        }
      }
      if (this.columns) return { data: this.projected(written), error: null };
      return { data: null, error: null };
    }

    if (this.mutation.kind === 'delete') {
      const doomed = this.matched();
      this.store[this.table] = rows.filter((row) => !doomed.includes(row));
      if (this.columns) return { data: this.projected(doomed), error: null };
      return { data: null, error: null };
    }

    const targets = this.matched();
    for (const row of targets) Object.assign(row, this.mutation.values);
    if (this.columns) return { data: this.projected(targets), error: null };
    return { data: null, error: null };
  }

  async maybeSingle() {
    const { data, error } = await this.run();
    return { data: data?.[0] ?? null, error };
  }

  async single() {
    const { data, error } = await this.run();
    if (error) return { data: null, error };
    if (!data?.length) return { data: null, error: { code: 'PGRST116', message: 'no rows' } };
    return { data: data[0], error: null };
  }

  then(resolve, reject) {
    return this.run().then(resolve, reject);
  }
}

export function createFakeSupabase(tables) {
  return {
    from(table) {
      if (!tables[table]) tables[table] = [];
      return new Query(tables, table);
    },
  };
}
