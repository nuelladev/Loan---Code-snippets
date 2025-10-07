const { Kafka } = require('kafkajs');
const axios = require('axios');

class EventProcessorService {
  constructor() {
    this.kafka = new Kafka({
      clientId: 'event-processor',
      brokers: process.env.KAFKA_BROKERS?.split(',') || ['localhost:9092']
    });
    
    this.consumer = this.kafka.consumer({ groupId: 'event-processor-group' });
    this.httpClient = axios.create();
  }

  async start() {
    await this.consumer.subscribe({ topic: 'loan-processing' });
    
    await this.consumer.run({
      eachMessage: async ({ topic, partition, message }) => {
        const event = JSON.parse(message.value.toString());
        
        switch (event.eventType) {
          case 'loan.application.submitted':
            await this.processLoanApplication(event);
            break;
          case 'credit.check.completed':
            await this.calculateRiskScore(event);
            break;
        }
      }
    });
  }

  async processLoanApplication(event) {
    const creditResult = await this.httpClient.post(
      'https://credit-bureau-api.com/check',
      { customerId: event.customerId }
    );
    
    await this.httpClient.patch(
      `http://loan-service/api/applications/${event.applicationId}`,
      { creditScore: creditResult.data.score }
    );
  }
}

const eventProcessor = new EventProcessorService();
eventProcessor.start().then(() => {
  console.log('Event processor started');
}).catch(console.error);