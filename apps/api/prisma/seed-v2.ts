import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/auth/password-hasher';

const prisma = new PrismaClient();

async function main() {
  const adminRole = await prisma.role.upsert({
    where: { code: 'admin' },
    update: {
      name: '管理员',
      description: '新版 ID 业务管理系统管理员'
    },
    create: {
      name: '管理员',
      code: 'admin',
      description: '新版 ID 业务管理系统管理员'
    }
  });

  const adminUsername = process.env.SEED_ADMIN_USERNAME?.trim();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;

  if (!adminUsername || !adminPassword) {
    throw new Error('V2 初始化需要配置 SEED_ADMIN_USERNAME 和 SEED_ADMIN_PASSWORD');
  }

  const adminPasswordHash = await hashPassword(adminPassword);
  const adminUser = await prisma.user.upsert({
    where: { username: adminUsername },
    update: {
      passwordHash: adminPasswordHash,
      displayName: process.env.SEED_ADMIN_DISPLAY_NAME?.trim() || '管理员',
      status: 'active',
      deletedAt: null
    },
    create: {
      username: adminUsername,
      passwordHash: adminPasswordHash,
      displayName: process.env.SEED_ADMIN_DISPLAY_NAME?.trim() || '管理员',
      status: 'active'
    }
  });

  await prisma.userRole.upsert({
    where: {
      userId_roleId: {
        userId: adminUser.id,
        roleId: adminRole.id
      }
    },
    update: {},
    create: {
      userId: adminUser.id,
      roleId: adminRole.id
    }
  });
}

main()
  .finally(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
