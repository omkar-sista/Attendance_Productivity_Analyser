import { PrismaClient } from '@prisma/client'

// This prevents multiple instances of Prisma Client in development
declare global {
  var prisma: PrismaClient | undefined
}

const prisma = global.prisma || new PrismaClient({
  transactionOptions: {
    maxWait: 10000, // 10 seconds
    // Set the timeout to slightly less than Vercel's 10s limit
    timeout: 9500,  // 9.5 seconds
  },
})

if (process.env.NODE_ENV !== 'production') global.prisma = prisma

export default prisma