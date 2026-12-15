import {
  ROAD_REPORT_CATEGORY_LABELS,
  ROAD_REPORT_STATUS_LABELS,
  type RoadReport,
} from '@vtp/shared-types';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/labels';

/** The headline of a road report: category, place, status, and what people said. Server-safe. */
export function RoadReportInfo({ report }: { report: RoadReport }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">{ROAD_REPORT_CATEGORY_LABELS[report.category]}</p>
        <Badge variant={report.status === 'verified' ? 'success' : 'warning'}>
          {ROAD_REPORT_STATUS_LABELS[report.status]}
        </Badge>
        {report.mine ? <Badge variant="outline">Tuyo</Badge> : null}
      </div>
      <p className="text-sm">
        {report.place}
        {report.routeName ? ` · ${report.routeName}` : ''}
      </p>
      {report.note ? <p className="text-sm text-muted-foreground">{report.note}</p> : null}
      <p className="text-xs text-muted-foreground">
        {formatDateTime(report.createdAt)} · {report.stillThere} dicen que sigue · {report.cleared}{' '}
        dicen que ya pasó
      </p>
    </div>
  );
}
