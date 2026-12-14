import { LoadingSkeleton } from './loading-skeleton';

describe('LoadingSkeleton', () => {
  it('creates stable bounded row and column placeholders', () => {
    const skeleton = new LoadingSkeleton();
    skeleton.rows = 20;
    skeleton.columns = 500;
    expect(skeleton.rowIndexes.length).toBe(12);
    expect(skeleton.columnIndexes.length).toBe(100);
    skeleton.rows = 0;
    skeleton.columns = Number.NaN;
    expect(skeleton.rowIndexes).toEqual([0]);
    expect(skeleton.columnIndexes).toEqual([0]);
  });

  it('uses the requested projection grid without inventing fields', () => {
    const skeleton = new LoadingSkeleton();
    skeleton.columns = 2;
    skeleton.gridColumns = 'minmax(210px, 1fr) minmax(100px, 1fr)';
    expect(skeleton.tableGrid).toBe(skeleton.gridColumns);
    skeleton.selectionColumn = true;
    expect(skeleton.tableGrid).toBe('30px ' + skeleton.gridColumns);
  });

  it('provides a default grid and deterministic placeholder widths', () => {
    const skeleton = new LoadingSkeleton();
    expect(skeleton.tableGrid).toBe('repeat(4, minmax(0, 1fr))');
    expect(skeleton.width(1, 2)).toBe(skeleton.width(1, 2));
    expect(skeleton.width(0, 0)).not.toBe(skeleton.width(1, 0));
  });
});
