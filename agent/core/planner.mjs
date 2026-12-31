const SPECIALIST_RULES = [
  { match: /traduct|i18n|langue|clé|cle/, specialists: ['language'] },
  { match: /sécurité|securite|secret|xss|permission|vulnérabilité|vulnerabilite/, specialists: ['security'] },
  { match: /seo|référencement|referencement|robots|sitemap|meta|balise/, specialists: ['seo'] },
  { match: /design|responsive|css|contraste|accessibil|ux|menu/, specialists: ['design'] },
  { match: /cyberveille|rss|cve|flux|article/, specialists: ['cyberwatch'] },
  { match: /code|javascript|html|import|composant|régression|regression/, specialists: ['code'] }
];

export function createMissionPlan(mission, options = {}) {
  if (!mission || typeof mission !== 'string') throw new TypeError('Une mission textuelle est requise.');
  const normalized = mission.toLowerCase();
  const specialists = [...new Set(
    SPECIALIST_RULES
      .filter(rule => rule.match.test(normalized))
      .flatMap(rule => rule.specialists)
  )];

  if (/audit|architecture du portfolio|etat.*portfolio|etat.*technique/i.test(normalized)) {
    specialists.splice(0, specialists.length,
      'code', 'design', 'security', 'seo', 'cyberwatch', 'language');
  }
  if (!specialists.length) specialists.push('code');

  const risk = /sécurité|securite|permission|workflow|main\.js|navigation\.js|langage|cyberveille/i.test(mission)
    ? 'HIGH'
    : 'LOW';

  return {
    objective: mission.trim(),
    files: options.files || [],
    specialists,
    controls: [
      'charger la constitution',
      'verifier les fichiers et imports',
      'executer les tests pertinents',
      'verifier les risques de regression'
    ],
    risk,
    dependencies: options.dependencies || [],
    tests: options.tests || ['node --test'],
    expectedResults: ['rapport structure', 'problemes priorises', 'actions recommandees']
  };
}
