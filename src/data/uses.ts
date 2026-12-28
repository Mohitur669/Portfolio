import type { UsesCategory } from '../types';

// TODO(mohitur): Add your specific hardware, editor, and terminal details here.
export const USES: UsesCategory[] = [
  {
    category: 'Languages & Frameworks',
    items: [
      { name: 'Java & Spring Boot 3', note: 'Spring MVC, Spring Security, Hibernate ORM, microservices' },
      { name: 'SQL (PostgreSQL)', note: 'Relational modeling, query tuning, migrations' },
      { name: 'TypeScript, Angular & React', note: 'Frontend web applications' },
      { name: 'Python & Swift', note: 'Scripting, data pipelines, and iOS client work' },
    ],
  },
  {
    category: 'Cloud, DevOps & AI',
    items: [
      { name: 'AWS', note: 'EC2, S3, Lambda, IAM, SNS, CloudWatch, Polly, Transcribe, Bedrock' },
      { name: 'Docker, Coolify & GitHub Actions', note: 'Containerization and CI/CD pipelines' },
      { name: 'Cloudflare Workers & Maven', note: 'Edge routing and Java builds' },
      { name: 'LLM & Speech APIs', note: 'AWS Bedrock, ElevenLabs, Sarvam AI' },
    ],
  },
  {
    category: 'Observability, Security & Tools',
    items: [
      { name: 'SonarQube, CodeQL & CodeScene', note: 'Static analysis and code quality gates' },
      { name: 'Sentry, New Relic & OASM', note: 'Exception tracking, log drains, and attack-surface monitoring' },
      { name: 'Postman & Swagger / OpenAPI', note: 'API design, testing, and contract documentation' },
    ],
  },
];
