#pragma once

#include "CoreMinimal.h"
#include "Blueprint/UserWidget.h"
#include "VidaLocaPhoneWidget.generated.h"

UENUM(BlueprintType)
enum class EVidaLocaPhoneApp : uint8
{
	Shop UMETA(DisplayName = "Tienda"),
	VipShop UMETA(DisplayName = "VIP Shop"),
	MarketP2P UMETA(DisplayName = "Mercado P2P"),
	Missions UMETA(DisplayName = "Misiones"),
	Heists UMETA(DisplayName = "Golpes / Heists"),
	Vehicles UMETA(DisplayName = "Vehiculos"),
	Properties UMETA(DisplayName = "Propiedades"),
	Casino UMETA(DisplayName = "Casino +18"),
	Clans UMETA(DisplayName = "Clanes"),
	Factions UMETA(DisplayName = "Facciones / Policia"),
};

UCLASS(Abstract)
class VIDALOCA_API UVidaLocaPhoneWidget : public UUserWidget
{
	GENERATED_BODY()

public:
	virtual void NativeConstruct() override;
	virtual void NativeDestruct() override;

	UPROPERTY(BlueprintReadOnly, Category = "VidaLoca|Phone")
	EVidaLocaPhoneApp CurrentApp = EVidaLocaPhoneApp::Shop;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|Phone")
	void OpenApp(EVidaLocaPhoneApp App);

	UFUNCTION(BlueprintImplementableEvent, Category = "VidaLoca|Phone")
	void BP_OnPhoneDataLoaded(
		EVidaLocaPhoneApp App,
		const FString& Endpoint,
		bool bSuccess,
		const FString& JsonPayload);

private:
	UFUNCTION()
	void HandleMmoResponse(
		const FString& AppId,
		const FString& Endpoint,
		bool bSuccess,
		const FString& PayloadOrError);

	static EVidaLocaPhoneApp AppFromId(const FString& AppId);
};
