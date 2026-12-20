// A failed dynamic import or a rejected SQLite initializer can remain cached for
// the lifetime of a worker. Distinguish it from a command or input error.
export class ToolLoadError extends Error {
  constructor(cause) {
    super('Tool files could not load. Check your connection and run again, or open the offline edition.', {
      cause,
    })
  }
}

export async function loadAsset(promise) {
  try {
    return await promise
  } catch (error) {
    throw new ToolLoadError(error)
  }
}
