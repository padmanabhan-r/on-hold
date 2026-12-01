// The Menu_Store in DynamoDB (call-engine Req 9.1; design.md "Menu_Store";
// tech.md: menu trees move to DynamoDB at deploy). One item per key in
// MENUS_TABLE: `pk` is the key (`demo-helpline#<anonId>`, or a companyId for
// a real company) and `tree` the menu-map serializeTree JSON. Like the file
// store, every item is read with loadTree when the server starts and the
// trees are served from memory, so a call never waits on DynamoDB; each
// change is written back, in order for each key. A write that fails is
// reported and the tree stays in memory. A tree holds menu prompts and keys,
// never a phone number.
import { PutItemCommand, ScanCommand, type AttributeValue } from '@aws-sdk/client-dynamodb';
import { loadTree, serializeTree, type CallPath, type MenuTree, type PathError, type Result } from '@on-hold/menu-map';
import type { DynamoSend } from './dynamo-counters.ts';
import type { MenuStore } from './ports.ts';
import { mergeInto } from './store.ts';

export class DynamoMenuStore implements MenuStore {
  readonly unreadable: string[] = []; // keys whose stored tree loadTree refused
  private readonly trees = new Map<string, MenuTree>();
  private readonly writes = new Map<string, Promise<void>>();
  private readonly client: DynamoSend;
  private readonly table: string;
  private readonly onWriteError: (error: unknown) => void;

  private constructor(client: DynamoSend, table: string, onWriteError: (error: unknown) => void) {
    this.client = client;
    this.table = table;
    this.onWriteError = onWriteError;
  }

  // Reads every stored tree, page by page. Throws if the table can't be read,
  // so a server that would forget every saved menu doesn't start.
  static async load(client: DynamoSend, table: string, onWriteError: (error: unknown) => void): Promise<DynamoMenuStore> {
    const store = new DynamoMenuStore(client, table, onWriteError);
    let start: Record<string, AttributeValue> | undefined;
    do {
      const out = await client.send(new ScanCommand({ TableName: table, ConsistentRead: true, ...(start === undefined ? {} : { ExclusiveStartKey: start }) }));
      for (const item of out.Items ?? []) {
        const key = item.pk?.S;
        if (key === undefined) continue;
        const json = item.tree?.S;
        const loaded = json === undefined ? null : loadTree(json);
        if (loaded?.ok === true) store.trees.set(key, loaded.value);
        else store.unreadable.push(key);
      }
      start = out.LastEvaluatedKey;
    } while (start !== undefined);
    return store;
  }

  get(key: string): MenuTree | null {
    return this.trees.get(key) ?? null;
  }

  set(key: string, tree: MenuTree): void {
    this.trees.set(key, tree);
    const item = { pk: { S: key }, tree: { S: serializeTree(tree) } };
    const previous = this.writes.get(key) ?? Promise.resolve();
    const next = previous
      .then(() => this.client.send(new PutItemCommand({ TableName: this.table, Item: item })))
      .then(
        () => undefined,
        (error: unknown) => this.onWriteError(error),
      );
    this.writes.set(key, next);
    void next.then(() => {
      if (this.writes.get(key) === next) this.writes.delete(key);
    });
  }

  merge(key: string, path: CallPath): Result<MenuTree, PathError> {
    const merged = mergeInto(this.trees.get(key), path);
    if (merged.ok) this.set(key, merged.value);
    return merged;
  }

  // Resolves once every write started so far has landed or failed.
  async flush(): Promise<void> {
    await Promise.all([...this.writes.values()]);
  }
}
