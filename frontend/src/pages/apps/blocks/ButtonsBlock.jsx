import { ActionBar } from '../ActionBar.jsx';
import { RecordContext } from '../useApps.js';
import { useContext } from 'react';
import { BlockFrame } from './BlockFrame.jsx';

/** Only buttons — placed anywhere on a page, they act on the record the page was opened for. */
export default function ButtonsBlock({ block, onSettings }) {
  const { recordId } = useContext(RecordContext);
  return (
    <BlockFrame block={block} onSettings={onSettings} bare hideHeader>
      {block.actions.block.length ? <ActionBar blockId={block.id} actions={block.actions.block} recordId={recordId} size="md" /> : <p className="text-sm text-muted">No buttons yet — add some from the block’s menu in Studio.</p>}
    </BlockFrame>
  );
}
