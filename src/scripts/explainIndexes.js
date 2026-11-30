import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { Contact } from '../models/contact.model.js';

/**
 * Runs MongoDB .explain('executionStats') on key queries to demonstrate
 * that declared indexes use IXSCAN instead of COLLSCAN.
 */
async function explainQueries() {
  await connectDatabase();
  await Contact.syncIndexes();

  const indexes = await Contact.collection.indexes();
  console.log('=== Índices registrados en la colección contacts ===');
  for (const idx of indexes) {
    console.log(`- ${idx.name}:`, JSON.stringify(idx.key), idx.unique ? '(UNIQUE)' : '');
  }

  console.log('\n=== 1. Explain: Búsqueda por categoría + favorito ordenada por apellido (ESR) ===');
  const compoundExplain = await Contact.find({ category: 'work', isFavorite: true })
    .sort({ lastName: 1, firstName: 1 })
    .explain('executionStats');
  printExplainSummary(compoundExplain);

  console.log('\n=== 2. Explain: Búsqueda exacta por email único ===');
  const emailExplain = await Contact.find({ email: 'ana.martinez@techcorp.com' }).explain(
    'executionStats'
  );
  printExplainSummary(emailExplain);

  console.log('\n=== 3. Explain: Búsqueda por etiqueta (Multikey Index) ===');
  const tagExplain = await Contact.find({ tags: 'mongodb' }).explain('executionStats');
  printExplainSummary(tagExplain);

  console.log('\n=== 4. Explain: Búsqueda de texto libre ($text) ===');
  const textExplain = await Contact.find({ $text: { $search: 'TechCorp' } }).explain(
    'executionStats'
  );
  printExplainSummary(textExplain);

  await disconnectDatabase();
}

function printExplainSummary(explainResult) {
  const winningPlan = explainResult?.queryPlanner?.winningPlan;
  const stats = explainResult?.executionStats;
  console.log(
    JSON.stringify(
      {
        winningStage: winningPlan?.stage,
        inputStage: winningPlan?.inputStage?.stage || winningPlan?.inputStage?.inputStage?.stage,
        indexName:
          winningPlan?.inputStage?.indexName ||
          winningPlan?.inputStage?.inputStage?.indexName ||
          winningPlan?.indexName ||
          'N/A',
        nReturned: stats?.nReturned,
        totalKeysExamined: stats?.totalKeysExamined,
        totalDocsExamined: stats?.totalDocsExamined,
        executionTimeMillis: stats?.executionTimeMillis
      },
      null,
      2
    )
  );
}

explainQueries().catch((err) => {
  console.error('[Explain] Error:', err);
  process.exit(1);
});
