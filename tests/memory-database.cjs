// Model the lifetime and serialization of read/write transactions while exercising
// the application's real public helpers. Store records are structured clones.
function database(initial) {
  const keyOf = row => String(row.id ?? [row.noteId, row.questionId]);
  const state = Object.fromEntries(Object.entries({ appMeta: [], ...initial }).map(([name, rows]) =>
    [name, new Map(rows.map(row => [keyOf(row), structuredClone(row)]))]));
  let last = Promise.resolve();
  return {
    state,
    failWrite: '',
    transaction(names) {
      const ready = last.then(() => structuredClone(state));
      let abort;
      const operate = fn => ready.then(draft => {
        if (abort) throw abort;
        try { return structuredClone(fn(draft)); }
        catch (e) { abort = e; throw e; }
      });
      const store = name => {
        const write = fn => operate(draft => {
          if (name === this.failWrite) throw Error('Write failed');
          return fn(draft[name]);
        });
        return {
          get: key => operate(d => d[name].get(String(key))),
          getKey: key => operate(d => d[name].has(String(key)) ? key : undefined),
          getAll: () => operate(d => [...d[name].values()]),
          index: index => ({
            getAll: key => operate(d => [...d[name].values()].filter(row =>
              row[{ 'by-lesson': 'lessonId', 'by-note': 'noteId', 'by-question': 'questionId' }[index]] === key)),
          }),
          put: row => write(table => { table.set(keyOf(row), structuredClone(row)); }),
          add: row => write(table => {
            const key = keyOf(row);
            if (table.has(key)) throw Error('Key exists');
            table.set(key, structuredClone(row));
          }),
          delete: key => write(table => { table.delete(String(key)); }),
          clear: () => write(table => { table.clear(); }),
        };
      };
      const done = ready.then(draft => new Promise((resolve, reject) => {
        setImmediate(() => {
          if (abort) return reject(abort);
          Object.assign(state, draft);
          resolve();
        });
      }));
      last = done.catch(() => {});
      return { objectStore: store, store: typeof names === 'string' ? store(names) : undefined, done };
    },
  };
}

module.exports = { database };
