/** Khớp `AnalysisSessionDto` của backend. */
export interface AnalysisSession {
  id: string;
  title: string;
  datasetIds: string[];
  createdAt: string;
  lastActivityAt: string;
}

/** Biểu đồ do agent vẽ (event `chart` / `artifacts.charts`): cột `x` là nhãn, cột `y` là giá trị số. */
export interface AgentChartSpec {
  type: 'bar' | 'line' | 'pie';
  title: string;
  x: string;
  y: string;
  data: Record<string, unknown>[];
}

export type MessageStatus = 'Streaming' | 'Completed' | 'Failed' | 'Cancelled';

/** Khớp `AnalysisMessageDto` của backend. */
export interface AnalysisMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  artifacts: { charts?: AgentChartSpec[]; sql?: string[] } | null;
  status: MessageStatus;
  errorCode: string | null;
  feedback: 1 | -1 | null;
  createdAt: string;
  completedAt: string | null;
}
