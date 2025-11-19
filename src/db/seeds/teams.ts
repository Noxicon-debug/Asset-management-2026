import { db } from '@/db';
import { teams, user } from '@/db/schema';
import { eq } from 'drizzle-orm';

async function main() {
    // First, get a valid user ID from the user table
    const users = await db.select({ id: user.id }).from(user).limit(1);
    
    if (users.length === 0) {
        console.error('❌ No users found in database. Please seed users first.');
        process.exit(1);
    }

    const creatorUserId = users[0].id;

    const sampleTeams = [
        {
            name: 'Engineering Team',
            description: 'Building the future of our platform',
            createdBy: creatorUserId,
            createdAt: new Date('2024-01-10'),
            updatedAt: new Date('2024-01-10'),
        },
        {
            name: 'Marketing Team',
            description: 'Spreading the word and growing our brand',
            createdBy: creatorUserId,
            createdAt: new Date('2024-01-12'),
            updatedAt: new Date('2024-01-12'),
        },
        {
            name: 'Sales Team',
            description: 'Closing deals and building relationships',
            createdBy: creatorUserId,
            createdAt: new Date('2024-01-15'),
            updatedAt: new Date('2024-01-15'),
        },
        {
            name: 'Support Team',
            description: 'Helping customers succeed',
            createdBy: creatorUserId,
            createdAt: new Date('2024-01-18'),
            updatedAt: new Date('2024-01-18'),
        },
        {
            name: 'Product Team',
            description: 'Designing amazing user experiences',
            createdBy: creatorUserId,
            createdAt: new Date('2024-01-20'),
            updatedAt: new Date('2024-01-20'),
        },
        {
            name: 'Data & Analytics Team',
            description: 'Turning data into insights',
            createdBy: creatorUserId,
            createdAt: new Date('2024-01-22'),
            updatedAt: new Date('2024-01-22'),
        },
        {
            name: 'Operations Team',
            description: 'Keeping everything running smoothly',
            createdBy: creatorUserId,
            createdAt: new Date('2024-01-25'),
            updatedAt: new Date('2024-01-25'),
        },
    ];

    await db.insert(teams).values(sampleTeams);
    
    console.log('✅ Teams seeder completed successfully');
}

main().catch((error) => {
    console.error('❌ Seeder failed:', error);
});