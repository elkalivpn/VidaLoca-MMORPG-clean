#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "VidaLocaCasinoStation.generated.h"

class USphereComponent;
class UCameraComponent;
class AVidaLocaCharacter;

UENUM(BlueprintType)
enum class EVidaLocaCasinoStationType : uint8
{
	SlotMachine UMETA(DisplayName = "Tragaperras"),
	BlackjackTable UMETA(DisplayName = "Mesa de Blackjack"),
	RouletteTable UMETA(DisplayName = "Mesa de Ruleta"),
	PokerTable UMETA(DisplayName = "Mesa de Poker PvP"),
	EntranceDoor UMETA(DisplayName = "Entrada al Gran Casino"),
	ExitDoor UMETA(DisplayName = "Salida a la Ciudad"),
};

UCLASS()
class VIDALOCA_API AVidaLocaCasinoStation : public AActor
{
	GENERATED_BODY()

public:
	AVidaLocaCasinoStation();

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Casino")
	TObjectPtr<USceneComponent> SceneRoot;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Casino")
	TObjectPtr<USphereComponent> InteractionSphere;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Casino")
	TObjectPtr<UCameraComponent> TableCamera;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|Casino")
	TObjectPtr<USceneComponent> SeatAnchor;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Casino")
	EVidaLocaCasinoStationType StationType = EVidaLocaCasinoStationType::SlotMachine;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Casino")
	FString StationLabel = TEXT("Tragaperras VIP");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Casino")
	FString TargetMapName = TEXT("L_Casino_Madrid_Luxury");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Casino")
	double MinBet = 25.0;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|Casino")
	FString DefaultCurrency = TEXT("EUR");

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Casino")
	bool Interact(AVidaLocaCharacter* Player);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Casino")
	void StandUp(AVidaLocaCharacter* Player);

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Casino")
	FString GetPromptText() const;

	UFUNCTION(BlueprintPure, Category = "VidaLoca|Casino")
	bool IsDoorStation() const;

protected:
	virtual void BeginPlay() override;

private:
	UFUNCTION()
	void HandleOverlapBegin(
		UPrimitiveComponent* OverlappedComp,
		AActor* OtherActor,
		UPrimitiveComponent* OtherComp,
		int32 OtherBodyIndex,
		bool bFromSweep,
		const FHitResult& SweepResult);

	UFUNCTION()
	void HandleOverlapEnd(
		UPrimitiveComponent* OverlappedComp,
		AActor* OtherActor,
		UPrimitiveComponent* OtherComp,
		int32 OtherBodyIndex);
};
