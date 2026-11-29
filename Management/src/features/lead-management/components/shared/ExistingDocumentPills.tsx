import { FileText, Plus } from 'lucide-react';
import { getDocumentStatus, statusClass } from '../documentStatus';
import type { DocType } from '../documentStatus';

interface ExistingDocumentPillsProps {
  title: string;
  type: DocType;
  documents: any[];
  activeId: string | null;
  onSelect: (doc: any) => void;
  onNew: () => void;
  newLabel: string;
  getNumber: (doc: any) => string;
}

const ExistingDocumentPills = ({ title, type, documents, activeId, onSelect, onNew, newLabel, getNumber }: ExistingDocumentPillsProps) => {
  if (documents.length === 0) return null;
  return (
    <div className="mb-5">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      <div className="flex flex-wrap gap-2">
        {documents.map((doc) => {
          const id = doc.id || doc._id;
          const { key, label } = getDocumentStatus(doc, type);
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(doc)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${
                activeId === id ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card text-muted-foreground hover:border-ring'
              }`}
            >
              <FileText className="h-4 w-4" />
              {getNumber(doc)}
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold uppercase ${statusClass(key)}`}>{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onNew}
          className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition ${
            activeId === null ? 'border-primary bg-primary/10 text-primary' : 'border-dashed border-border text-muted-foreground hover:border-ring'
          }`}
        >
          <Plus className="h-4 w-4" /> {newLabel}
        </button>
      </div>
    </div>
  );
};

export default ExistingDocumentPills;
