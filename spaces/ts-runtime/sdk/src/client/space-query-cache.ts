import {
  notifyManager,
  QueryCache,
  skipToken,
  type DefaultError,
  type Query,
  type QueryClient,
  type QueryFunction,
  type QueryFunctionContext,
  type QueryKey,
  type QueryOptions,
  type QueryState,
  type WithRequired,
} from "@tanstack/react-query";

type AnyQuery = Query<any, any, any, any>;

/** What has happened since a direct save to a read that can hold data from before it. */
interface OldRead {
  /** No view was showing it at some point, so the next view that opens it must not start with it. */
  leftScreen: boolean;
  /** A fetch has begun, so its answer holds what was saved. */
  refetching: boolean;
  /** A view with its own `initialData` has opened it. If it were dropped, that older data would come back. */
  coversInitialData: boolean;
}

/**
 * The query cache of a Space. It decides when a read from before a save is dropped, so that the next view
 * that opens it waits for the server and does not put the old copy into one-shot `useState` or `useRef` state.
 *
 * After a `useMutation` save, the client marks every read out of date. Such a read is dropped once no view
 * shows it. After a save made by calling an action directly, `recordSave` remembers the older reads. Such a
 * read keeps its data until a view opens it, because code that waited for the save can still add to it. A view
 * that brings its own `initialData` can't start empty, so it opens with the cached copy and asks the server again.
 * That copy stays until the server has answered, even when the view closes first or the answer fails.
 */
export class SpaceQueryCache extends QueryCache {
  readonly #oldReads = new WeakMap<AnyQuery, OldRead>();
  /** The reads that the app has changed itself since they were fetched, such as a list it added to. */
  readonly #changedByApp = new WeakSet<AnyQuery>();
  #startingRead = false;

  constructor() {
    super();
    this.subscribe((event) => {
      const { query } = event;
      const old = this.#oldReads.get(query);
      if (event.type === "observerRemoved" && old?.coversInitialData !== true && query.getObserversCount() === 0 && query.state.isInvalidated) {
        this.remove(query);
        return;
      }
      if (old !== undefined && !query.isActive()) old.leftScreen = true;
      if (event.type !== "updated") return;
      if (event.action.type === "fetch" && old !== undefined) old.refetching = true;
      if (event.action.type !== "success") return;
      const byApp = event.action.manual === true;
      if (byApp) this.#changedByApp.add(query);
      else this.#changedByApp.delete(query);
      if (byApp || old?.refetching === true) this.#oldReads.delete(query);
    });
  }

  /** True while a query starts its fetch, so that an action called right then is known to be a read. */
  get startingRead(): boolean {
    return this.#startingRead;
  }

  /**
   * Runs a query's fetch. It is the `persister` of every query, the option that wraps their `queryFn`.
   * TanStack makes a query with a persister `offlineFirst` unless its `networkMode` is set.
   */
  readonly startRead = <T, K extends QueryKey>(
    queryFn: QueryFunction<T, K>,
    context: QueryFunctionContext<K>,
  ): T | Promise<T> => {
    this.#startingRead = true;
    try {
      return queryFn(context);
    } finally {
      this.#startingRead = false;
    }
  };

  /** Drops the reads that are marked out of date, now or once no view shows them. */
  dropUnused(): void {
    notifyManager.batch(() => {
      for (const query of this.findAll({ predicate: ({ state }) => state.isInvalidated })) {
        if (query.isActive()) this.#oldReads.delete(query);
        else this.remove(query);
      }
    });
  }

  /**
   * Records a direct save that began at `startedAt` and has just succeeded. What the app changed while it
   * ran still counts as current, because it can hold an edit that the server does not have yet.
   */
  recordSave(startedAt: number): void {
    for (const query of this.getAll()) {
      const changedSince = this.#changedByApp.has(query) && query.state.dataUpdatedAt > startedAt;
      if (changedSince) continue;
      const coversInitialData = this.#oldReads.get(query)?.coversInitialData ?? false;
      this.#oldReads.set(query, { leftScreen: !query.isActive(), refetching: false, coversInitialData });
    }
  }

  override build<TQueryFnData = unknown, TError = DefaultError, TData = TQueryFnData, TQueryKey extends QueryKey = QueryKey>(
    client: QueryClient,
    options: WithRequired<QueryOptions<TQueryFnData, TError, TData, TQueryKey>, "queryKey"> & {
      enabled?: boolean | ((query: AnyQuery) => boolean);
    },
    state?: QueryState<TData, TError>,
  ): Query<TQueryFnData, TError, TData, TQueryKey> {
    const query = super.build(client, options, state);
    const old = this.#oldReads.get(query);
    if (old?.leftScreen !== true) return query;
    const enabled = typeof options.enabled === "function" ? options.enabled(query) : options.enabled;
    if (options.queryFn === undefined || options.queryFn === skipToken || enabled === false) return query;
    const seed = typeof options.initialData === "function" ? (options.initialData as () => unknown)() : options.initialData;
    if (seed !== undefined) {
      old.coversInitialData = true;
      query.invalidate();
      return query;
    }
    this.remove(query);
    return super.build(client, options, state);
  }
}
