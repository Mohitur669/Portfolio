import type { SkillGroup } from '../types';

export const SKILLS: SkillGroup[] = [
  {
    label: 'Languages/Core',
    items: ['Java', 'SQL (PostgreSQL)', 'Data Structures & Algorithms', 'Object-Oriented Programming (OOP)'],
  },
  {
    label: 'Frameworks/\u200BBackend',
    items: ['Spring Boot 3', 'Spring MVC', 'Spring Security', 'Hibernate ORM', 'Microservices Architecture'],
  },
  {
    label: 'Cloud/DevOps',
    items: [
      'AWS (EC2, S3, Lambda, IAM, SNS, CloudWatch, Polly, Transcribe, Bedrock)',
      'Docker',
      'Git',
      'GitHub Actions',
      'Coolify',
      'CI/CD',
      'Maven',
      'Cloudflare Workers',
    ],
  },
  {
    label: 'APIs/Web',
    items: ['RESTful APIs', 'Swagger/OpenAPI', 'WebSocket (STOMP)'],
  },
  {
    label: 'AI/GenAI',
    items: ['AWS Bedrock', 'LLM API integration (ElevenLabs, Sarvam AI)'],
  },
  {
    label: 'Security/\u200BObservability',
    items: ['SonarQube', 'CodeQL', 'CodeScene', 'OASM', 'Sentry', 'New Relic'],
  },
  {
    label: 'Tools/Practices',
    items: ['Postman', 'Agile/Scrum', 'Discord Webhook Automation'],
  },
];
