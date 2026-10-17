// k6: 20 phiên chat song song, mỗi phiên 3 câu hỏi tuần tự, với agent ở chế độ LLM giả (spec Sprint 6 mục 4).
// Chạy: xem README.md. Env: API_URL, TOKEN (access token của user có analysis.use), DATASET_ID.
import http from 'k6/http';
import { check } from 'k6';

const API = __ENV.API_URL || 'http://host.docker.internal:5082/api/v1';
const QUESTIONS = ['Có bao nhiêu đơn?', 'Doanh thu theo khu vực?', 'Danh mục nào bán chạy nhất?'];

export const options = {
  scenarios: { chat: { executor: 'per-vu-iterations', vus: 20, iterations: 1, maxDuration: '5m' } },
  insecureSkipTLSVerify: true,
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:send}': ['p(95)<15000'],
  },
};

const headers = () => ({
  Authorization: `Bearer ${__ENV.TOKEN}`,
  'Content-Type': 'application/json',
});

export default function () {
  const session = http.post(`${API}/analysis/sessions`, JSON.stringify({ datasetIds: [__ENV.DATASET_ID] }), {
    headers: headers(),
    tags: { name: 'session' },
  });
  check(session, { 'tạo phiên 201': (r) => r.status === 201 });
  if (session.status !== 201) return;
  const id = session.json('id');

  for (const q of QUESTIONS) {
    // k6 đọc hết luồng SSE rồi mới trả response: thời lượng = cả câu trả lời.
    const res = http.post(`${API}/analysis/sessions/${id}/messages`, JSON.stringify({ content: q }), {
      headers: headers(),
      tags: { name: 'send' },
      timeout: '120s',
    });
    check(res, {
      'gửi câu 200': (r) => r.status === 200,
      'có event done': (r) => typeof r.body === 'string' && r.body.includes('event: done'),
    });
  }
}
